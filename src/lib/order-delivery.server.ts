import { customerProductName } from "@/lib/product-display";
import { completeDelivery, deliveryUnits, deliveryValue } from "@/lib/delivery-content";
import { replacementPresentation } from "@/lib/delivery-replacement";

export async function readOrderDeliveries(
  orderId: string,
  userId: string,
  opts: { resume?: boolean } = {},
) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: order, error: orderError } = await db
    .from("orders")
    .select("id,user_id,status,environment,payment_status")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw new Error("Não foi possível consultar o pedido.");
  if (!order || order.user_id !== userId) return { allowed: false as const, items: [] };
  if (
    opts.resume !== false &&
    order.payment_status === "confirmed" &&
    ["paid", "processing", "awaiting_delivery"].includes(order.status)
  ) {
    const { data: attempt, error: attemptError } = await db
      .from("payment_attempts")
      .select("external_reference")
      .eq("order_id", order.id)
      .eq("status", "confirmed")
      .like("external_reference", "sicoob:%")
      .maybeSingle();
    if (attemptError) throw new Error("Não foi possível conferir o pagamento da entrega.");
    if (attempt?.external_reference) {
      const { error } = await db.rpc("sicoob_retry_digital_delivery_service", {
        p_order_id: order.id,
        p_reference: attempt.external_reference,
      });
      if (error) throw new Error("Não foi possível retomar a entrega. Tente novamente.");
    }
  }
  const { data: allItems, error: itemsError } = await db
    .from("order_items")
    .select("id,product_name,quantity,product_id,products(delivery_type)")
    .eq("order_id", order.id);
  if (itemsError) throw new Error("Não foi possível consultar os itens.");
  // Todo o estoque é digital: não filtramos por delivery_type; itens classificados como "manual" seguem as mesmas regras de dados.
  const items = allItems ?? [];
  const ids = items.map((i) => i.id);
  const { data: dels, error: deliveriesError } = ids.length
    ? await db
        .from("order_item_deliveries")
        .select(
          "id,order_item_id,status,secure_payload,delivered_at,environment,inventory_item_id,inventory_items(status,sold_order_item_id,batch_id,inventory_batches(environment))",
        )
        .in("order_item_id", ids)
    : { data: [], error: null };
  if (deliveriesError) throw new Error("Não foi possível consultar a entrega.");
  const { data: soldUnits, error: unitsError } = ids.length
    ? await db
        .from("inventory_items")
        .select("id,product_id,status,sold_order_item_id,inventory_batches(environment)")
        .in("sold_order_item_id", ids)
    : { data: [], error: null };
  if (unitsError) throw new Error("Não foi possível conferir as unidades entregues.");
  return {
    allowed: true as const,
    order: {
      status: order.status,
      paymentStatus: order.payment_status,
      environment: order.environment,
    },
    items: (items ?? []).map((item) => {
      const d = dels?.find((delivery) => delivery.order_item_id === item.id);
      const inventory = d?.inventory_items;
      const environmentValid =
        d?.environment === order.environment &&
        (!d?.inventory_item_id ||
          (inventory?.status === "sold" &&
            inventory.sold_order_item_id === item.id &&
            inventory.inventory_batches?.environment === order.environment));
      const units = soldUnits?.filter((unit) => unit.sold_order_item_id === item.id) ?? [];
      const linkedUnitsValid =
        !d?.inventory_item_id ||
        (units.length === item.quantity &&
          units.every(
            (unit) =>
              unit.status === "sold" &&
              unit.product_id === item.product_id &&
              unit.inventory_batches?.environment === order.environment,
          ));
      const closed = ["cancelled", "refunded", "charged_back"].includes(order.status);
      const ready =
        !closed &&
        linkedUnitsValid &&
        order.payment_status === "confirmed" &&
        d?.status === "delivered" &&
        environmentValid &&
        completeDelivery(d.secure_payload, item.quantity);
      // Entrega marcada como concluída, mas sem dados completos vinculados: inconsistência para conferência, nunca silenciosa.
      const inconsistent =
        !closed &&
        order.payment_status === "confirmed" &&
        d?.status === "delivered" &&
        environmentValid &&
        !ready;
      return {
        id: d?.id ?? item.id,
        orderItemId: item.id,
        productName: customerProductName(item.product_name),
        status: ready ? "delivered" : "awaiting_delivery",
        deliveredAt: ready ? (d?.delivered_at ?? null) : null,
        inconsistent,
        replacement: ready ? replacementPresentation(d?.secure_payload, item.quantity) : null,
        value: ready ? deliveryValue(d?.secure_payload) : null,
        quantity: item.quantity,
        productId: item.product_id,
        units: ready ? deliveryUnits(d?.secure_payload, item.quantity) : null,
        // Cópia do formato gravada na entrega: muda­nças futuras no formato não reinterpretam estes dados.
        formatSnapshot: ready
          ? ((d?.secure_payload as { format?: unknown } | null)?.format ?? null)
          : null,
      };
    }),
  };
}
