// Alerta de saldo baixo no fornecedor de Proxy. Roda dentro da rotina autenticada de cada minuto.
// Só faz GET /balance (nunca compra nem recarrega) e avisa os Super Admins no sino e por e-mail.
import {
  decideBalanceAlert,
  formatBrl,
  parseSupplierBalanceCents,
  shouldCheckBalance,
  type BalanceAlertState,
} from "@/lib/proxy-balance-alert";

type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

const STATE_KEY = "balance_alert_state";
const ADMIN_LINK = "/admin/proxy";
const SITE_ORIGIN = "https://francocontingencia.com";

async function readState(db: Db): Promise<BalanceAlertState | null> {
  const { data } = await db
    .from("proxy_supplier_cache" as never)
    .select("body")
    .eq("provider", "proxybr")
    .eq("cache_key", STATE_KEY)
    .maybeSingle();
  return (data as { body: BalanceAlertState } | null)?.body ?? null;
}

async function saveState(db: Db, state: BalanceAlertState) {
  const now = new Date().toISOString();
  // expires_at distante: esta linha guarda estado, não é cache de leitura.
  await db.from("proxy_supplier_cache" as never).upsert({
    provider: "proxybr",
    cache_key: STATE_KEY,
    body: state,
    fetched_at: now,
    expires_at: "2999-01-01T00:00:00Z",
  } as never);
}

export type BalanceAlertOutcome =
  "skipped" | "ok" | "low_quiet" | "alerted" | "unreadable" | "error";

export async function checkProxySupplierBalance(
  db: Db,
  now = Date.now(),
): Promise<{ status: BalanceAlertOutcome; notified?: number; emailed?: number }> {
  const state = await readState(db);
  if (!shouldCheckBalance(state, now)) return { status: "skipped" };
  const { proxyBrFromEnv } = await import("@/lib/proxybr.server");
  let cents: number | null;
  try {
    cents = parseSupplierBalanceCents(await (await proxyBrFromEnv()).balance());
  } catch {
    return { status: "error" };
  }
  if (cents === null) {
    await saveState(db, { ...(state ?? {}), checked_at: new Date(now).toISOString() });
    return { status: "unreadable" };
  }
  const decision = decideBalanceAlert(state, cents, now);
  // Grava antes de avisar: uma falha no aviso nunca vira repetição a cada minuto.
  await saveState(db, decision.next);
  if (decision.level === "ok") return { status: "ok" };
  if (!decision.alert) return { status: "low_quiet" };

  const { data: admins } = await db.from("user_roles").select("user_id").eq("role", "super_admin");
  const ids = [...new Set((admins ?? []).map((a) => a.user_id as string))];
  const value = formatBrl(cents);
  const empty = decision.level === "empty";
  const title = empty ? "Saldo da Proxy acabou" : "Saldo da Proxy está baixo";
  const body = empty
    ? `Saldo no fornecedor: ${value}. Não dá para entregar nem 1 proxy ISP — recarregue antes de novas vendas.`
    : `Saldo no fornecedor: ${value}. Recarregue para as próximas compras de Proxy não ficarem sem entrega.`;
  let notified = 0;
  if (ids.length) {
    const { error } = await db
      .from("notifications")
      .insert(ids.map((user_id) => ({ user_id, title, body, kind: "proxy", link: ADMIN_LINK })));
    if (!error) notified = ids.length;
  }
  let emailed = 0;
  try {
    const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
    for (const id of ids) {
      const { data: u } = await db.auth.admin.getUserById(id);
      const email = u?.user?.email;
      if (!email) continue;
      try {
        const r = await sendTemplateEmail("proxy-balance-low", email, {
          templateData: { balance: value, empty, link: `${SITE_ORIGIN}${ADMIN_LINK}` },
          idempotencyKey: `proxy-balance-low:${decision.next.alerted_at}:${id}`,
        });
        if (r.sent) emailed++;
      } catch {
        /* o aviso no sino já foi gravado */
      }
    }
  } catch {
    /* e-mail indisponível: o aviso no sino continua valendo */
  }
  return { status: "alerted", notified, emailed };
}
