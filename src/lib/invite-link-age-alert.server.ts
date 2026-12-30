// Aviso diário (a partir das 9h de São Paulo) de BMS à venda cujo link de convite tem 25 dias ou mais.
// Roda dentro da rotina autenticada de cada minuto. Só avisa: nunca pausa, esconde ou altera estoque/entrega.
import {
  formatDayBr,
  groupLinkAlerts,
  LINK_LIFETIME_DAYS,
  saoPauloDay,
  shouldSendDailyAlert,
  type LinkUnit,
} from "@/lib/invite-link-age";

type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

const STATE_KEY = "invite_link_age_alert";
const ADMIN_LINK = "/admin/estoque";
const SITE_ORIGIN = "https://francocontingencia.com";

type Row = {
  product_id: number;
  created_at: string;
  inventory_batches: {
    environment: string;
    link_generated_on: string | null;
    created_at: string;
  } | null;
  products: { name: string } | null;
};

export async function checkInviteLinkAges(db: Db, now = Date.now()) {
  const { data: st } = await db
    .from("ops_alert_state")
    .select("value")
    .eq("key", STATE_KEY)
    .maybeSingle();
  const lastDay = ((st?.value ?? {}) as { last_day?: string }).last_day ?? null;
  if (!shouldSendDailyAlert(lastDay, now)) return { status: "skipped" as const };
  const today = saoPauloDay(now);
  const { data, error } = await db
    .from("inventory_items")
    .select(
      "product_id,created_at,inventory_batches!inner(environment,link_generated_on,created_at),products(name)",
    )
    .eq("status", "available")
    .eq("inventory_batches.environment", "production")
    .ilike("secret_payload->>value", "%facebook.com/invitation%")
    .limit(5000);
  if (error) return { status: "error" as const };
  const units: LinkUnit[] = ((data ?? []) as unknown as Row[]).map((r) => ({
    productId: r.product_id,
    productName: r.products?.name ?? `Produto #${r.product_id}`,
    // Sem data informada na importação, vale o dia em que o lote entrou no site.
    generatedOn:
      r.inventory_batches?.link_generated_on ??
      saoPauloDay(Date.parse(r.inventory_batches?.created_at ?? r.created_at)),
  }));
  const groups = groupLinkAlerts(units, today);
  // Grava antes de avisar: uma falha no aviso nunca vira repetição a cada minuto.
  await db.from("ops_alert_state").upsert({
    key: STATE_KEY,
    value: { last_day: today, groups: groups.length },
    updated_at: new Date(now).toISOString(),
  });
  if (!groups.length) return { status: "ok" as const };

  const expired = groups.filter((g) => g.level === "expired").reduce((s, g) => s + g.count, 0);
  const soon = groups.filter((g) => g.level === "warn").reduce((s, g) => s + g.count, 0);
  const title = expired
    ? `${expired} BMS à venda com link vencido`
    : `${soon} BMS com link perto de vencer`;
  const body =
    groups
      .slice(0, 4)
      .map(
        (g) =>
          `${g.count}× #${g.productId} (link de ${formatDayBr(g.generatedOn)}, ${g.level === "expired" ? "vencido" : `vence ${formatDayBr(g.expiresOn)}`})`,
      )
      .join(" · ") +
    (groups.length > 4 ? " · e mais" : "") +
    ". Troque os links para não entregar link vencido.";

  const { data: admins } = await db.from("user_roles").select("user_id").eq("role", "super_admin");
  const ids = [...new Set((admins ?? []).map((a) => a.user_id as string))];
  let notified = 0;
  if (ids.length) {
    const { error: nErr } = await db
      .from("notifications")
      .insert(
        ids.map((user_id) => ({ user_id, title, body, kind: "inventory", link: ADMIN_LINK })),
      );
    if (!nErr) notified = ids.length;
  }
  let emailed = 0;
  try {
    const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
    const templateGroups = groups.map((g) => ({
      product: `#${g.productId} ${g.productName}`,
      count: g.count,
      generated: formatDayBr(g.generatedOn),
      expires: formatDayBr(g.expiresOn),
      expired: g.level === "expired",
      daysLeft: Math.max(0, LINK_LIFETIME_DAYS - g.ageDays),
    }));
    for (const id of ids) {
      const { data: u } = await db.auth.admin.getUserById(id);
      const email = u?.user?.email;
      if (!email) continue;
      try {
        const r = await sendTemplateEmail("invite-links-expiring", email, {
          templateData: { groups: templateGroups, link: `${SITE_ORIGIN}${ADMIN_LINK}` },
          idempotencyKey: `invite-links-expiring:${today}:${id}`,
        });
        if (r.sent) emailed++;
      } catch {
        /* o aviso no sino já foi gravado */
      }
    }
  } catch {
    /* e-mail indisponível: o aviso no sino continua valendo */
  }
  return { status: "alerted" as const, groups: groups.length, notified, emailed };
}
