import {
  PROXY_EXPIRY_CUTOFF,
  PROXY_NO_PIX_SECONDS,
  shouldCancelNoPixOrder,
} from "@/lib/proxy-expiry";

/** Cancela pedidos de Proxy sem PIX há mais de 3 min (só após o corte). Nada é cobrado. */
export async function cancelStaleNoPixProxyOrders(limit = 20) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const olderThan = new Date(Date.now() - PROXY_NO_PIX_SECONDS * 1000).toISOString();
  const { data, error } = await db
    .from("proxy_subscriptions")
    .select("id,status,created_at")
    .eq("status", "awaiting_payment")
    .gte("created_at", PROXY_EXPIRY_CUTOFF)
    .lt("created_at", olderThan)
    .limit(limit);
  if (error) {
    console.error("proxy-nopix", error.message.slice(0, 80));
    return [];
  }
  const out: string[] = [];
  for (const s of data ?? []) {
    const { data: f } = await db
      .from("proxy_fulfillments")
      .select("state")
      .eq("subscription_id", s.id)
      .maybeSingle();
    if (
      !shouldCancelNoPixOrder({
        status: s.status,
        created_at: s.created_at,
        fulfillmentState: f?.state ?? null,
      })
    )
      continue;
    const { data: upd } = await db
      .from("proxy_subscriptions")
      .update({ status: "cancelled" })
      .eq("id", s.id)
      .eq("status", "awaiting_payment")
      .select("id");
    if (!upd?.length) continue;
    await db.from("proxy_subscription_events").insert({
      subscription_id: s.id,
      event_type: "cancelled",
      from_status: "awaiting_payment",
      to_status: "cancelled",
      description: "Pedido sem PIX por mais de 3 minutos",
    } as never);
    out.push(s.id);
  }
  return out;
}
