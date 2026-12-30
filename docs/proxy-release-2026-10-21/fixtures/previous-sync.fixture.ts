// Grava o resultado de um pedido do fornecedor na assinatura Franco (server-only).
// Credenciais só cifradas; status só muda para valores reconhecidos.
import { credentialPayload, mapSupplierStatus, type SupplierOrder } from "@/lib/proxybr-orders";
import { credentialAad, encryptCredential } from "@/lib/proxy-credentials.server";

type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

export async function storeSupplierOrder(
  db: Db,
  sub: { id: string; owner_id: string; status: string },
  order: SupplierOrder,
  reason: string,
) {
  let stored = 0;
  for (const p of order.proxies) {
    const pid = String(p.short_id ?? p.uuid ?? p.id ?? "");
    if (!pid) continue;
    const c = await encryptCredential(
      JSON.stringify(credentialPayload(p)),
      credentialAad(sub.id, pid),
    );
    await db
      .from("proxy_credentials" as never)
      .upsert(
        { subscription_id: sub.id, owner_id: sub.owner_id, supplier_proxy_id: pid, ...c } as never,
        { onConflict: "subscription_id,supplier_proxy_id" } as never,
      );
    stored++;
  }
  const mapped = mapSupplierStatus(order.status);
  const active = order.proxies.filter((p) => (p.status ?? "active") === "active").length;
  const patch: Record<string, unknown> = {
    external_id: order.uuid,
    last_sync_at: new Date().toISOString(),
    sync_error: null,
    ...(order.startsAt ? { cycle_start: order.startsAt } : {}),
    ...(order.expiresAt ? { cycle_end: order.expiresAt } : {}),
    ...(order.proxies.length ? { operational_quantity: active } : {}),
    ...(mapped ? { status: mapped } : {}),
  };
  await db
    .from("proxy_subscriptions")
    .update(patch as never)
    .eq("id", sub.id);
  if (mapped && mapped !== sub.status) {
    await db.from("proxy_subscription_events").insert({
      subscription_id: sub.id,
      event_type: "supplier_sync",
      from_status: sub.status,
      to_status: mapped,
      description: `Status atualizado pelo fornecedor (${reason}).`,
    } as never);
  }
  return { stored, status: mapped ?? sub.status };
}
