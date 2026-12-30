import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { safeIlikeTerm } from "@/lib/pg-search";

/**
 * Central de Logs (somente Super Admin). Reaproveita os registros que já existem —
 * não cria um segundo sistema: security_activities, security_events, security_alerts,
 * admin_audit_log, order_events e wallet_ledger. Leitura apenas.
 */
export type LogCategory = "all" | "auth" | "admin" | "orders" | "finance" | "security";
export type LogRow = {
  id: string;
  at: string;
  category: Exclude<LogCategory, "all">;
  type: string;
  summary: string;
  userId: string | null;
  userLabel: string | null;
  ip: string | null;
  environment: string | null;
  userAgent: string | null;
  severity: "info" | "warning" | "critical";
  details: string;
};

async function superAdmin(context: { userId: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!data) throw new Error("Somente Super Admin.");
  return supabaseAdmin as any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const input = z.object({
  category: z.enum(["all", "auth", "admin", "orders", "finance", "security"]).default("all"),
  user: z.string().trim().max(120).default(""),
  search: z.string().trim().max(120).default(""),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  ip: z.string().trim().max(64).default(""),
  environment: z.enum(["all", "production", "sandbox"]).default("all"),
  limit: z.number().int().min(10).max(500).default(150),
});

export const getLogCenter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => input.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const to = data.to ?? new Date().toISOString();
    const from = data.from ?? new Date(Date.now() - 7 * 864e5).toISOString();

    let userIds: string[] | null = null;
    if (data.user) {
      const q = safeIlikeTerm(data.user);
      const { data: found } = await db
        .from("profiles")
        .select("user_id")
        .or(`email.ilike.%${q}%,username.ilike.%${q}%,display_name.ilike.%${q}%`)
        .limit(50);
      const ids: string[] = (found ?? []).map((r: { user_id: string }) => r.user_id);
      if (/^[0-9a-f-]{36}$/i.test(q)) ids.push(q);
      userIds = ids;
      if (ids.length === 0)
        return { rows: [] as LogRow[], summary: await summary(db), range: { from, to } };
    }
    const want = (c: LogCategory) => data.category === "all" || data.category === c;
    const scope = (q: any, col: string) => {
      // eslint-disable-line @typescript-eslint/no-explicit-any
      q = q
        .gte("created_at", from)
        .lte("created_at", to)
        .order("created_at", { ascending: false })
        .limit(data.limit);
      return userIds ? q.in(col, userIds) : q;
    };
    const none = Promise.resolve({ data: [] });
    const [acts, evs, alerts, audits, orderEvs, ledger] = await Promise.all([
      want("auth")
        ? scope(
            db
              .from("security_activities")
              .select(
                "id,user_id,event_type,summary,user_agent,masked_ip,ip,approximate_location,status,metadata,created_at",
              ),
            "user_id",
          )
        : none,
      want("security")
        ? scope(
            db
              .from("security_events")
              .select("id,user_id,kind,severity,description,ip,user_agent,metadata,created_at"),
            "user_id",
          )
        : none,
      want("security")
        ? scope(
            db
              .from("security_alerts")
              .select("id,user_id,kind,severity,title,details,status,created_at"),
            "user_id",
          )
        : none,
      want("admin")
        ? scope(
            db
              .from("admin_audit_log")
              .select(
                "id,actor_user_id,action,entity_type,entity_id,reason,ip,user_agent,created_at,before_data,after_data",
              ),
            "actor_user_id",
          )
        : none,
      want("orders")
        ? scope(
            db
              .from("order_events")
              .select(
                "id,order_id,event_type,from_status,to_status,description,actor_user_id,created_at",
              ),
            "actor_user_id",
          )
        : none,
      want("finance")
        ? scope(
            db
              .from("wallet_ledger")
              .select(
                "id,user_id,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,description,environment,actor_admin_id,adjustment_reason,created_at",
              ),
            "user_id",
          )
        : none,
    ]);
    const sev = (s: unknown): LogRow["severity"] =>
      s === "critical" || s === "high"
        ? "critical"
        : s === "warning" || s === "medium"
          ? "warning"
          : "info";
    const raw = [
      ...(acts.data ?? []).map((r: any) => ({
        id: `a-${r.id}`,
        at: r.created_at,
        category: "auth",
        type: r.event_type,
        summary: r.summary ?? r.event_type,
        userId: r.user_id,
        userLabel: null,
        ip: r.ip ?? r.masked_ip ?? null,
        environment: null,
        userAgent: r.user_agent,
        severity: /fail|block|suspeit/i.test(`${r.event_type} ${r.status}`) ? "warning" : "info",
        details: { status: r.status, local: r.approximate_location, ...r.metadata },
      })), // eslint-disable-line @typescript-eslint/no-explicit-any
      ...(evs.data ?? []).map((r: any) => ({
        id: `e-${r.id}`,
        at: r.created_at,
        category: "security",
        type: r.kind,
        summary: r.description ?? r.kind,
        userId: r.user_id,
        userLabel: null,
        ip: r.ip ?? null,
        environment: r.metadata?.environment ?? null,
        userAgent: r.user_agent,
        severity: r.metadata?.outcome === "refused" ? "warning" : sev(r.severity),
        details: r.metadata,
      })), // eslint-disable-line @typescript-eslint/no-explicit-any
      ...(alerts.data ?? []).map((r: any) => ({
        id: `s-${r.id}`,
        at: r.created_at,
        category: "security",
        type: `alerta: ${r.kind}`,
        summary: r.title,
        userId: r.user_id,
        userLabel: null,
        ip: null,
        environment: null,
        userAgent: null,
        severity: sev(r.severity),
        details: { status: r.status, ...r.details },
      })), // eslint-disable-line @typescript-eslint/no-explicit-any
      ...(audits.data ?? []).map((r: any) => ({
        id: `d-${r.id}`,
        at: r.created_at,
        category: "admin",
        type: r.action,
        summary: `${r.action} · ${r.entity_type}${r.entity_id ? ` ${r.entity_id}` : ""}${r.reason ? ` — ${r.reason}` : ""}`,
        userId: r.actor_user_id,
        userLabel: null,
        ip: r.ip ?? null,
        environment: r.after_data?.environment ?? r.before_data?.environment ?? null,
        userAgent: r.user_agent,
        severity: /denied/.test(r.action) ? "warning" : "info",
        details: { antes: r.before_data, depois: r.after_data },
      })), // eslint-disable-line @typescript-eslint/no-explicit-any
      ...(orderEvs.data ?? []).map((r: any) => ({
        id: `o-${r.id}`,
        at: r.created_at,
        category: "orders",
        type: r.event_type,
        summary: r.description ?? `${r.from_status ?? ""} → ${r.to_status ?? ""}`,
        userId: r.actor_user_id,
        userLabel: null,
        ip: null,
        environment: null,
        userAgent: null,
        severity: r.event_type?.includes("cancel") ? "warning" : "info",
        details: { pedido: r.order_id, de: r.from_status, para: r.to_status },
      })), // eslint-disable-line @typescript-eslint/no-explicit-any
      ...(ledger.data ?? []).map((r: any) => ({
        id: `w-${r.id}`,
        at: r.created_at,
        category: "finance",
        type: r.entry_type,
        summary: `${r.description ?? r.entry_type} · ${(Number(r.real_amount_cents) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} (${r.environment})`,
        userId: r.user_id,
        userLabel: null,
        ip: null,
        environment: r.environment,
        userAgent: null,
        severity: r.actor_admin_id ? "warning" : "info",
        details: {
          saldo_apos: r.real_balance_after_cents,
          promo: r.promo_amount_cents,
          admin: r.actor_admin_id,
          motivo: r.adjustment_reason,
        },
      })), // eslint-disable-line @typescript-eslint/no-explicit-any
    ] as Array<Omit<LogRow, "details"> & { details: unknown }>;
    const rows: LogRow[] = raw.map((r) => ({
      ...r,
      details: JSON.stringify(r.details ?? {}, null, 2),
    }));
    const s = data.search.toLowerCase();
    const filtered = rows
      .filter((r) => !s || `${r.type} ${r.summary}`.toLowerCase().includes(s))
      .filter((r) => !data.ip || (r.ip ?? "").includes(data.ip))
      .filter((r) => data.environment === "all" || r.environment === data.environment)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, data.limit);
    const ids = [...new Set(filtered.map((r) => r.userId).filter(Boolean))] as string[];
    if (ids.length) {
      const { data: profs } = await db
        .from("profiles")
        .select("user_id,username,email")
        .in("user_id", ids);
      const map = new Map(
        (profs ?? []).map((p: { user_id: string; username: string; email: string }) => [
          p.user_id,
          p.username || p.email,
        ]),
      );
      for (const r of filtered)
        r.userLabel = r.userId ? ((map.get(r.userId) as string) ?? null) : null;
    }
    return { rows: filtered, summary: await summary(db), range: { from, to } };
  });

async function summary(db: any) {
  // eslint-disable-line @typescript-eslint/no-explicit-any
  const start = new Date();
  start.setUTCHours(3, 0, 0, 0);
  if (start > new Date()) start.setUTCDate(start.getUTCDate() - 1); // 00:00 Brasília
  const since = start.toISOString();
  const c = (q: any) => q.then((r: { count: number | null }) => r.count ?? 0); // eslint-disable-line @typescript-eslint/no-explicit-any
  const head = { count: "exact", head: true };
  const [logins, fails, orders, finance, admin, security, active] = await Promise.all([
    c(
      db
        .from("security_activities")
        .select("id", head)
        .gte("created_at", since)
        .ilike("event_type", "login%")
        .not("event_type", "ilike", "%fail%"),
    ),
    c(
      db
        .from("security_activities")
        .select("id", head)
        .gte("created_at", since)
        .ilike("event_type", "%fail%"),
    ),
    c(db.from("orders").select("id", head).gte("created_at", since)),
    c(db.from("wallet_ledger").select("id", head).gte("created_at", since)),
    c(db.from("admin_audit_log").select("id", head).gte("created_at", since)),
    c(db.from("security_events").select("id", head).gte("created_at", since)),
    db
      .from("security_activities")
      .select("user_id")
      .gte("created_at", since)
      .limit(5000)
      .then(
        (r: { data: { user_id: string }[] | null }) =>
          new Set((r.data ?? []).map((x) => x.user_id)).size,
      ),
  ]);
  return { logins, fails, activeUsers: active, orders, finance, admin, security, since };
}
