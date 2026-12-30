import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

const filters = z.object({
  days: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(7),
  page: z.string().max(200).optional(),
  event: z.string().max(60).optional(),
  product: z.string().max(40).optional(),
  device: z.enum(["mobile", "tablet", "desktop"]).optional(),
  visitor: z.enum(["all", "anon", "auth"]).default("all"),
});

type Row = {
  created_at: string;
  event: string;
  session_id: string | null;
  page: string | null;
  element: string | null;
  entity_type: string | null;
  entity_id: string | null;
  device: string | null;
  user_id: string | null;
};

const top = (rows: Row[], pick: (r: Row) => string | null, n = 10) => {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = pick(r);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([label, count]) => ({ label, count }));
};

const CLICKS = new Set([
  "nav_click",
  "product_click",
  "category_click",
  "click",
  "add_to_cart_click",
  "delivery_click",
  "support_click",
  "whatsapp_click",
  "banner_click",
  "partner_click",
]);
const PRODUCT = new Set(["product_view", "product_click"]);

/** "Comportamento dos visitantes" — somente Admin com analytics:read. Compra só conta se o pedido foi pago (confirmado no servidor). */
export const getVisitorBehavior = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => filters.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "analytics:read");
    const from = new Date();
    if (data.days === 1) from.setHours(0, 0, 0, 0);
    else from.setTime(Date.now() - data.days * 86400000);
    let q = db
      .from("analytics_events")
      .select("created_at,event,session_id,page,element,entity_type,entity_id,device,user_id")
      .gte("created_at", from.toISOString())
      .order("created_at", { ascending: false })
      .limit(20000);
    if (data.page) q = q.eq("page", data.page);
    if (data.event) q = q.eq("event", data.event);
    if (data.device) q = q.eq("device", data.device);
    if (data.visitor === "anon") q = q.is("user_id", null);
    if (data.visitor === "auth") q = q.not("user_id", "is", null);
    const { data: raw, error } = await q;
    if (error) throw new Error("Não foi possível carregar os eventos.");
    let rows = (raw ?? []) as Row[];
    if (data.product) {
      const sessions = new Set(
        rows
          .filter((r) => r.entity_type === "product" && r.entity_id === data.product)
          .map((r) => r.session_id),
      );
      rows = rows.filter((r) => sessions.has(r.session_id));
    }
    const bySession = new Map<string, Row[]>();
    for (const r of rows)
      if (r.session_id)
        (bySession.get(r.session_id) ?? bySession.set(r.session_id, []).get(r.session_id)!).push(r);

    // Compra confirmada = pedido da loja com payment_status "paid" (PIX confirmado no servidor) ou
    // Proxy com pagamento confirmado (saldo debitado pelo servidor). Conjunto de IDs: cada pedido conta 1 vez.
    const created = rows.filter((r) => r.event === "order_created" && r.entity_id);
    const orderIds = [
      ...new Set(created.filter((r) => r.entity_type !== "proxy").map((r) => r.entity_id!)),
    ];
    const proxyIds = [
      ...new Set(created.filter((r) => r.entity_type === "proxy").map((r) => r.entity_id!)),
    ];
    const paid = new Set<string>();
    for (let i = 0; i < orderIds.length; i += 200) {
      const { data: o } = await db
        .from("orders")
        .select("id")
        .in("id", orderIds.slice(i, i + 200))
        .eq("payment_status", "paid");
      for (const x of o ?? []) paid.add(x.id);
    }
    for (let i = 0; i < proxyIds.length; i += 200) {
      const { data: f } = await db
        .from("proxy_fulfillments")
        .select("subscription_id")
        .in("subscription_id", proxyIds.slice(i, i + 200))
        .not("payment_reference", "is", null);
      for (const x of f ?? []) paid.add(x.subscription_id);
    }
    const funnel = { product: 0, cart: 0, checkout: 0, paid: 0 };
    let panelSessions = 0;
    for (const evs of bySession.values()) {
      const has = (f: (r: Row) => boolean) => evs.some(f);
      if (has((r) => (r.page ?? "").startsWith("/dashboard"))) panelSessions++;
      if (!has((r) => PRODUCT.has(r.event))) continue;
      funnel.product++;
      if (!has((r) => r.event === "add_to_cart")) continue;
      funnel.cart++;
      if (!has((r) => r.event === "checkout_start")) continue;
      funnel.checkout++;
      if (has((r) => r.event === "order_created" && !!r.entity_id && paid.has(r.entity_id)))
        funnel.paid++;
    }
    const productIds = top(
      rows.filter((r) => r.entity_type === "product" && PRODUCT.has(r.event)),
      (r) => r.entity_id,
      10,
    );
    const { data: names } = productIds.length
      ? await db
          .from("products")
          .select("id,name")
          .in("id", productIds.map((p) => Number(p.label)).filter(Number.isFinite))
      : { data: [] };
    const nameOf = new Map((names ?? []).map((n) => [String(n.id), n.name]));
    return {
      totals: {
        sessions: bySession.size,
        pageViews: rows.filter((r) => r.event === "page_view").length,
        clicks: rows.filter((r) => CLICKS.has(r.event)).length,
        panelSessions,
        confirmedPurchases: paid.size,
        truncated: rows.length >= 20000,
      },
      topPages: top(
        rows.filter((r) => r.event === "page_view"),
        (r) => r.page,
      ),
      topButtons: top(
        rows.filter((r) => CLICKS.has(r.event)),
        (r) => (r.element ? `${r.element}` : null),
      ),
      topProducts: productIds.map((p) => ({
        id: p.label,
        label: nameOf.get(p.label) ?? `Produto #${p.label}`,
        count: p.count,
      })),
      funnel,
      events: rows.slice(0, 200).map((r) => ({
        at: r.created_at,
        event: r.event,
        page: r.page,
        element: r.element,
        device: r.device,
        session: r.session_id,
        authenticated: !!r.user_id,
        entity: r.entity_id ? `${r.entity_type ?? ""}:${r.entity_id}` : null,
      })),
    };
  });

export const getSessionTimeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sessionId: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "analytics:read");
    const { data: rows, error } = await db
      .from("analytics_events")
      .select("created_at,event,page,element,entity_type,entity_id,device,user_id")
      .eq("session_id", data.sessionId)
      .order("created_at")
      .limit(500);
    if (error) throw new Error("Não foi possível carregar a sessão.");
    return (rows ?? []).map((r) => ({
      at: r.created_at,
      event: r.event,
      page: r.page,
      element: r.element,
      device: r.device,
      authenticated: !!r.user_id,
      entity: r.entity_id ? `${r.entity_type ?? ""}:${r.entity_id}` : null,
    }));
  });
