import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { bmAssetId } from "@/lib/bm-asset-id";
import { blockFields } from "@/lib/inventory-blocks";

/**
 * Estoque de BMs (somente leitura): uma linha por unidade importada, inclusive vendidas.
 * Nunca devolve o conteúdo da unidade — apenas o ID real da BM, quando identificável.
 */
export const listBmInventory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "inventory:read");
    const { data: products, error: pErr } = await db
      .from("products")
      .select("id,name,platform")
      .is("deleted_at", null);
    if (pErr) throw new Error("Não foi possível carregar os produtos.");
    const ids = (products ?? []).map((p) => p.id);
    if (!ids.length) return { rows: [], batches: [] };
    const [{ data: batches }, { data: items, error }] = await Promise.all([
      db
        .from("inventory_batches")
        .select("id,product_id,label,status,environment,created_at")
        .in("product_id", ids),
      db
        .from("inventory_items")
        .select(
          "id,batch_id,product_id,status,secret_payload,sold_order_item_id,delivered_at,reserved_until,created_at",
        )
        .in("product_id", ids)
        .order("created_at")
        .limit(20000),
    ]);
    if (error) throw new Error("Não foi possível carregar o estoque.");
    const soldIds = [
      ...new Set((items ?? []).map((i) => i.sold_order_item_id).filter(Boolean)),
    ] as string[];
    const { data: ois } = soldIds.length
      ? await db.from("order_items").select("id,order_id,orders(order_number)").in("id", soldIds)
      : { data: [] as never[] };
    const oiMap = new Map((ois ?? []).map((o) => [o.id, o]));
    const pName = new Map((products ?? []).map((p) => [p.id, p.name]));
    const pPlat = new Map((products ?? []).map((p) => [p.id, (p.platform ?? "").trim()]));
    const bMap = new Map((batches ?? []).map((b) => [b.id, b]));
    const rows = (items ?? []).map((i) => {
      const p = i.secret_payload as Record<string, unknown> | null;
      const v = p && typeof p === "object" ? (p["value"] ?? p["credencial"]) : null;
      const oi = i.sold_order_item_id ? oiMap.get(i.sold_order_item_id) : undefined;
      const b = i.batch_id ? bMap.get(i.batch_id) : undefined;
      return {
        id: i.id,
        platform: pPlat.get(i.product_id) || null,
        productId: i.product_id,
        productName: pName.get(i.product_id) ?? `#${i.product_id}`,
        batchId: i.batch_id,
        batchLabel: b?.label ?? null,
        batchStatus: b?.status ?? null,
        environment: b?.environment ?? null,
        status: i.status,
        bmId:
          typeof v === "string"
            ? (bmAssetId(v) ?? blockFields(v)?.find((f) => f.label === "ID Google")?.value ?? null)
            : null,
        orderId: oi?.order_id ?? null,
        orderNumber: (oi?.orders as { order_number?: number } | null)?.order_number ?? null,
        soldLinkMissing: i.status === "sold" && !oi,
        soldAt: i.status === "sold" ? i.delivered_at : null,
      };
    });
    // Cancelados: unidades que estiveram reservadas para pedidos realmente cancelados (registro de reserva existente).
    const { data: cOrders } = await db
      .from("orders")
      .select("id,order_number,updated_at")
      .eq("status", "cancelled")
      .limit(2000);
    const cIds = (cOrders ?? []).map((o) => o.id);
    const [{ data: resv }, { data: evs }] = cIds.length
      ? await Promise.all([
          db
            .from("inventory_reservations")
            .select("id,inventory_item_id,order_id,status,created_at")
            .in("order_id", cIds),
          db
            .from("order_events")
            .select("order_id,description,created_at")
            .eq("event_type", "cancelled")
            .in("order_id", cIds),
        ])
      : [{ data: [] as never[] }, { data: [] as never[] }];
    const oMap = new Map((cOrders ?? []).map((o) => [o.id, o]));
    const evMap = new Map((evs ?? []).map((e) => [e.order_id, e]));
    const iMap = new Map((items ?? []).map((i) => [i.id, i]));
    const cancelled = (resv ?? []).map((r) => {
      const it = iMap.get(r.inventory_item_id);
      const b = it?.batch_id ? bMap.get(it.batch_id) : undefined;
      const o = oMap.get(r.order_id);
      const e = evMap.get(r.order_id);
      const p = it?.secret_payload as Record<string, unknown> | null;
      const v = p && typeof p === "object" ? (p["value"] ?? p["credencial"]) : null;
      return {
        id: r.inventory_item_id,
        kind: "order" as const,
        productId: it?.product_id ?? null,
        productName: it ? (pName.get(it.product_id) ?? null) : null,
        batchId: it?.batch_id ?? null,
        batchLabel: b?.label ?? null,
        bmId: typeof v === "string" ? bmAssetId(v) : null,
        unitStatus: it?.status ?? null,
        orderId: r.order_id,
        orderNumber: o?.order_number ?? null,
        reservedAt: r.created_at,
        cancelledAt: e?.created_at ?? null,
        reason: e?.description ?? null,
      };
    });
    const disabled = rows
      .filter((r) => r.status === "disabled")
      .map((r) => ({
        id: r.id,
        kind: "unit" as const,
        productId: r.productId,
        productName: r.productName,
        batchId: r.batchId,
        batchLabel: r.batchLabel,
        bmId: r.bmId,
        unitStatus: r.status,
        orderId: null,
        orderNumber: null,
        reservedAt: null,
        cancelledAt: null,
        reason: null,
      }));
    // Abertos: o estoque comercial exige produto em todo lote; registros sem produto só existem no Controle interno.
    const { data: ic } = await db
      .from("internal_control_records")
      .select("id,name,platform,identifier,batch_label,status,created_at,updated_at")
      .is("product_id", null)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(5000);
    const open = (ic ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      platform: r.platform,
      identifier: r.identifier,
      batchLabel: r.batch_label,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
    return {
      rows,
      cancelled: [...cancelled, ...disabled],
      open,
      batches: (batches ?? []).map((b) => ({
        id: b.id,
        label: b.label,
        productId: b.product_id,
        productName: pName.get(b.product_id) ?? "",
        status: b.status,
      })),
    };
  });
