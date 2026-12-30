// Identificador durável antes das credenciais; entrega somente com commit atômico.
import { credentialPayload, parseOrderResponse, type SupplierOrder } from "@/lib/proxybr-orders";
import { credentialAad, encryptCredential } from "@/lib/proxy-credentials.server";

type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

export class DeliveryIntegrityError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function markDeliveryPending(
  db: Db,
  subscriptionId: string,
  code: string,
  reason: string,
) {
  const { data, error } = await db
    .from("proxy_fulfillments" as never)
    .select("id,state")
    .eq("subscription_id", subscriptionId)
    .maybeSingle();
  const f = data as { id: string; state: string } | null;
  if (error) throw new Error("Não foi possível ler o acompanhamento da entrega.");
  if (!f || !["purchase_in_flight", "indeterminate", "manual_review"].includes(f.state)) return;
  const { data: updated, error: writeError } = await db
    .from("proxy_fulfillments" as never)
    .update({
      state: "indeterminate",
      last_error_code: code,
      last_error: reason,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", f.id)
    .eq("state", f.state)
    .select("id");
  if (writeError) throw new Error("Não foi possível registrar a pendência de entrega.");
  if (!(updated as unknown[] | null)?.length) return;
  const { error: subError } = await db
    .from("proxy_subscriptions")
    .update({ sync_error: reason } as never)
    .eq("id", subscriptionId);
  const { error: eventError } = await db.from("proxy_fulfillment_events" as never).insert({
    fulfillment_id: f.id,
    from_state: f.state,
    to_state: "indeterminate",
    reason: `${code}: ${reason}`,
  } as never);
  if (subError || eventError)
    throw new Error("Não foi possível registrar todo o histórico da pendência.");
}

export async function storeSupplierOrder(
  db: Db,
  sub: { id: string; owner_id: string; status: string },
  order: SupplierOrder,
  reason: string,
) {
  try {
    const { data: remembered, error: linkError } = await db.rpc(
      "proxy_delivery_remember" as never,
      { p_subscription: sub.id, p_supplier_uuid: order.uuid } as never,
    );
    if (linkError || remembered !== true)
      throw new DeliveryIntegrityError(
        "operation_link_failed",
        "Falha ao preservar a operação no fornecedor; análise necessária.",
      );
    const { data: saved, error: readError } = await db
      .from("proxy_subscriptions")
      .select("plan_snapshot")
      .eq("id", sub.id)
      .maybeSingle();
    const snap = saved?.plan_snapshot as { config?: { quantity?: unknown } } | null;
    const expected = Number(snap?.config?.quantity);
    if (readError || !Number.isInteger(expected) || expected < 1)
      throw new DeliveryIntegrityError(
        "quantity_unverified",
        "Quantidade comprada não verificável; análise necessária.",
      );
    if (order.proxies.length !== expected)
      throw new DeliveryIntegrityError(
        "quantity_mismatch",
        `Fornecedor retornou ${order.proxies.length} de ${expected} proxies; entrega pendente.`,
      );
    if (order.status !== "active")
      throw new DeliveryIntegrityError(
        "supplier_not_active",
        "Operação do fornecedor ainda não está ativa.",
      );
    const ids = new Set<string>();
    const credentials = [];
    for (const p of order.proxies) {
      const pid = String(p.short_id ?? p.uuid ?? p.id ?? "").trim();
      const payload = credentialPayload(p);
      const host = payload.host ?? payload.ip;
      const port = payload.port_http ?? payload.port_socks5;
      if (
        !pid ||
        ids.has(pid) ||
        p.status !== "active" ||
        !host?.trim() ||
        !port ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535 ||
        !payload.username?.trim() ||
        !payload.password?.trim()
      ) {
        throw new DeliveryIntegrityError(
          "invalid_proxy_data",
          "Proxy sem identificador único ou dados de conexão completos; análise necessária.",
        );
      }
      ids.add(pid);
      credentials.push({
        supplier_proxy_id: pid,
        ...(await encryptCredential(JSON.stringify(payload), credentialAad(sub.id, pid))),
      });
    }
    const { data: committed, error: commitError } = await db.rpc(
      "proxy_delivery_commit" as never,
      {
        p_subscription: sub.id,
        p_supplier_uuid: order.uuid,
        p_credentials: credentials,
        p_reason: reason,
        p_starts_at: order.startsAt,
        p_expires_at: order.expiresAt,
      } as never,
    );
    if (commitError || committed !== true)
      throw new DeliveryIntegrityError(
        "storage_failed",
        "Gravação durável não confirmada; recuperar consultando a operação existente.",
      );
    return { stored: credentials.length, status: "active" };
  } catch (e) {
    const err =
      e instanceof DeliveryIntegrityError
        ? e
        : new DeliveryIntegrityError(
            "delivery_uncertain",
            "Entrega não confirmada; análise necessária.",
          );
    await markDeliveryPending(db, sub.id, err.code, err.message);
    throw err;
  }
}

/** GET-only recovery, using only a persisted operation ID. No purchase client is loaded. */
export async function syncSupplierLifecycle(
  db: Db,
  subscriptionId: string,
  getOrder: (uuid: string) => Promise<unknown>,
) {
  const { data, error } = await db
    .from("proxy_fulfillments" as never)
    .select("state,supplier_order_uuid")
    .eq("subscription_id", subscriptionId)
    .maybeSingle();
  const f = data as { state: string; supplier_order_uuid: string | null } | null;
  if (error || !f || f.state === "manual_delivered")
    throw new Error("Pedido indisponível para sincronização.");
  if (f.state !== "provisioned") return recoverSupplierDelivery(db, subscriptionId, getOrder);
  if (!f.supplier_order_uuid) throw new Error("Operação desconhecida; análise manual necessária.");
  const order = parseOrderResponse(await getOrder(f.supplier_order_uuid));
  if (order.uuid !== f.supplier_order_uuid)
    throw new DeliveryIntegrityError(
      "operation_mismatch",
      "Operação consultada diverge do identificador salvo.",
    );
  const { data: status, error: writeError } = await db.rpc(
    "proxy_lifecycle_sync" as never,
    {
      p_subscription: subscriptionId,
      p_supplier_uuid: order.uuid,
      p_status: order.status,
      p_starts_at: order.startsAt,
      p_expires_at: order.expiresAt,
    } as never,
  );
  if (writeError || typeof status !== "string")
    throw new Error("Validade não sincronizada; dados anteriores preservados.");
  return { stored: 0, status };
}

export async function recoverSupplierDelivery(
  db: Db,
  subscriptionId: string,
  getOrder: (uuid: string) => Promise<unknown>,
) {
  const { data, error } = await db
    .from("proxy_fulfillments" as never)
    .select("state,supplier_order_uuid")
    .eq("subscription_id", subscriptionId)
    .maybeSingle();
  const f = data as { state: string; supplier_order_uuid: string | null } | null;
  if (
    error ||
    !f ||
    !["purchase_in_flight", "indeterminate", "manual_review", "provisioned"].includes(f.state)
  )
    throw new Error("Pedido indisponível para recuperação.");
  if (!f.supplier_order_uuid) {
    await markDeliveryPending(
      db,
      subscriptionId,
      "operation_unknown",
      "Operação do fornecedor desconhecida; análise manual, sem recompra.",
    );
    throw new Error("Operação desconhecida; análise manual necessária.");
  }
  try {
    const order = parseOrderResponse(await getOrder(f.supplier_order_uuid));
    if (order.uuid !== f.supplier_order_uuid)
      throw new DeliveryIntegrityError(
        "operation_mismatch",
        "Operação consultada diverge do identificador salvo.",
      );
    const { data: sub, error: subError } = await db
      .from("proxy_subscriptions")
      .select("id,owner_id,status")
      .eq("id", subscriptionId)
      .maybeSingle();
    if (subError || !sub) throw new Error("Assinatura não encontrada.");
    return await storeSupplierOrder(db, sub, order, "recuperação por consulta");
  } catch (e) {
    if (!(e instanceof DeliveryIntegrityError))
      await markDeliveryPending(
        db,
        subscriptionId,
        "recovery_uncertain",
        "Consulta incerta; aguarda análise, sem recompra.",
      );
    else await markDeliveryPending(db, subscriptionId, e.code, e.message);
    throw e;
  }
}
