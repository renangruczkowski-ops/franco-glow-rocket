import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

type Db = Awaited<ReturnType<typeof admin>>;

async function audit(
  db: Db,
  actor: string,
  action: string,
  entityId: string | null,
  after: unknown,
  reason?: string,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: "order",
    entity_id: entityId,
    before_data: null as never,
    after_data: after as never,
    reason: reason ?? null,
  });
}

async function logEvent(
  db: Db,
  orderId: string,
  eventType: string,
  payload: {
    from?: string | null;
    to?: string | null;
    description?: string;
    actor?: string | null;
  },
) {
  await db.from("order_events").insert({
    order_id: orderId,
    event_type: eventType,
    from_status: payload.from ?? null,
    to_status: payload.to ?? null,
    description: payload.description ?? null,
    actor_user_id: payload.actor ?? null,
  });
}

const ORDER_STATUSES = [
  "awaiting_payment",
  "paid",
  "processing",
  "awaiting_delivery",
  "delivered",
  "completed",
  "cancelled",
  "refunded",
  "charged_back",
  "fraudulent",
] as const;

/* ---------------- Listagem paginada ---------------- */

export const listOrdersPage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        search: z.string().trim().max(120).default(""),
        status: z.string().trim().max(40).default("all"),
        paymentStatus: z.string().trim().max(40).default("all"),
        environment: z.enum(["all", "production", "sandbox"]).default("all"),
        page: z.number().int().min(1).default(1),
        pageSize: z.number().int().min(5).max(100).default(20),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:read");
    let query = db
      .from("orders")
      .select(
        "id,order_number,user_id,status,payment_status,payment_method,subtotal_cents,discount_cents,total_cents,environment,created_at",
        { count: "exact" },
      );
    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.paymentStatus !== "all") query = query.eq("payment_status", data.paymentStatus);
    if (data.environment !== "all") query = query.eq("environment", data.environment);
    if (data.search) {
      const numeric = Number(data.search.replace(/\D/g, ""));
      if (Number.isFinite(numeric) && numeric > 0) query = query.eq("order_number", numeric);
    }
    const from = (data.page - 1) * data.pageSize;
    const {
      data: orders,
      error,
      count,
    } = await query.order("created_at", { ascending: false }).range(from, from + data.pageSize - 1);
    if (error) throw new Error("Não foi possível carregar os pedidos.");

    const ids = (orders ?? []).map((o) => o.id);
    const userIds = [...new Set((orders ?? []).map((o) => o.user_id).filter(Boolean))] as string[];
    const [items, profiles] = await Promise.all([
      ids.length
        ? db
            .from("order_items")
            .select("id,order_id,product_id,product_name,quantity,total_cents")
            .in("order_id", ids)
        : Promise.resolve({ data: [] as never[] }),
      userIds.length
        ? db.from("profiles").select("user_id,username,email,display_name").in("user_id", userIds)
        : Promise.resolve({ data: [] as never[] }),
    ]);
    const profileMap = new Map((profiles.data ?? []).map((p) => [p.user_id, p]));
    // O que o cliente recebeu: só ID/nome de cada unidade (links e senhas ficam no "Ver ativo entregue").
    const itemRows = (items.data ?? []) as Array<{
      id: string;
      order_id: string;
      product_name: string;
      quantity: number;
    }>;
    const deliveries = itemRows.length
      ? await db
          .from("order_item_deliveries")
          .select("order_item_id,status,delivered_at,secure_payload")
          .in(
            "order_item_id",
            itemRows.map((i) => i.id),
          )
      : { data: [] as never[] };
    const { receivedSummary } = await import("@/lib/admin-order-received");
    const receivedMap = new Map<
      string,
      Array<{
        productName: string;
        quantity: number;
        status: string;
        deliveredAt: string | null;
        summary: ReturnType<typeof receivedSummary>;
      }>
    >();
    for (const d of (deliveries.data ?? []) as Array<{
      order_item_id: string;
      status: string;
      delivered_at: string | null;
      secure_payload: unknown;
    }>) {
      const item = itemRows.find((i) => i.id === d.order_item_id);
      if (!item) continue;
      const list = receivedMap.get(item.order_id) ?? [];
      list.push({
        productName: item.product_name,
        quantity: item.quantity,
        status: d.status,
        deliveredAt: d.delivered_at,
        summary:
          d.status === "delivered" ? receivedSummary(d.secure_payload, item.quantity ?? 1) : null,
      });
      receivedMap.set(item.order_id, list);
    }
    const itemMap = new Map<
      string,
      Array<{
        product_id: number | null;
        product_name: string;
        quantity: number;
        total_cents: number;
      }>
    >();
    for (const item of (items.data ?? []) as Array<{
      order_id: string;
      product_id: number | null;
      product_name: string;
      quantity: number;
      total_cents: number;
    }>) {
      const list = itemMap.get(item.order_id) ?? [];
      list.push(item);
      itemMap.set(item.order_id, list);
    }

    return {
      total: count ?? 0,
      orders: (orders ?? []).map((order) => {
        const profile = order.user_id ? profileMap.get(order.user_id) : undefined;
        return {
          ...order,
          customer: profile?.display_name || profile?.username || "Cliente",
          customerEmail: profile?.email ?? "",
          items: itemMap.get(order.id) ?? [],
          received: receivedMap.get(order.id) ?? [],
        };
      }),
    };
  });

/* ---------------- Compras de Proxy (visão geral, sem duplicar registros) ---------------- */

/**
 * Resumo somente-leitura das compras de Proxy para a tela geral de Pedidos.
 * Os registros continuam em proxy_subscriptions/proxy_fulfillments (Admin → Proxy);
 * aqui só aparecem para rastreabilidade: número, cliente, plano, valor, gateway, pagamento e entrega.
 */
export const listProxyOrdersSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ limit: z.number().int().min(5).max(100).default(30) }).parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:read");
    const { data: subs, error } = await db
      .from("proxy_subscriptions")
      .select(
        "id,number,owner_id,status,quantity,total_cents,payment_method,is_qa,environment,plan_snapshot,created_at,updated_at",
      )
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (error) throw new Error("Não foi possível carregar as compras de Proxy.");
    const ids = (subs ?? []).map((s) => s.id);
    const userIds = [...new Set((subs ?? []).map((s) => s.owner_id).filter(Boolean))] as string[];
    const [fulfillments, profiles] = await Promise.all([
      ids.length
        ? db
            .from("proxy_fulfillments")
            .select(
              "subscription_id,state,payment_method,payment_reference,supplier_order_uuid,last_error,updated_at",
            )
            .in("subscription_id", ids)
        : Promise.resolve({ data: [] as never[] }),
      userIds.length
        ? db.from("profiles").select("user_id,username,email,display_name").in("user_id", userIds)
        : Promise.resolve({ data: [] as never[] }),
    ]);
    const fulfillmentMap = new Map(
      (fulfillments.data ?? []).map((f) => [f.subscription_id as string, f]),
    );
    const profileMap = new Map((profiles.data ?? []).map((p) => [p.user_id, p]));
    return {
      orders: (subs ?? []).map((sub) => {
        const profile = sub.owner_id ? profileMap.get(sub.owner_id) : undefined;
        const f = fulfillmentMap.get(sub.id);
        const ref = String(f?.payment_reference ?? "");
        const gateway = ref.startsWith("asaas")
          ? "Asaas"
          : ref.startsWith("sicoob:")
            ? "Sicoob"
            : (f?.payment_method ?? sub.payment_method) === "wallet"
              ? "Carteira"
              : (f?.payment_method ?? sub.payment_method ?? null);
        const snap = (sub.plan_snapshot ?? {}) as { public_name?: string };
        return {
          id: sub.id,
          number: sub.number,
          customer: profile?.display_name || profile?.username || "Cliente",
          customerEmail: profile?.email ?? "",
          planName: snap.public_name ?? "Proxy",
          quantity: sub.quantity,
          totalCents: sub.total_cents,
          gateway,
          paymentState: f?.state ?? null,
          deliveryStatus: sub.status,
          delivered: Boolean(f?.supplier_order_uuid),
          lastError: f?.last_error ?? null,
          environment: sub.environment ?? (sub.is_qa ? "sandbox" : "production"),
          createdAt: sub.created_at,
          updatedAt: sub.updated_at,
        };
      }),
    };
  });

/* ---------------- Detalhe com linha do tempo ---------------- */

export const getOrderDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:read");
    const { data: order, error } = await db
      .from("orders")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !order) throw new Error("Pedido não encontrado.");
    const { data: items } = await db.from("order_items").select("*").eq("order_id", data.id);
    const itemIds = (items ?? []).map((i) => i.id);
    const [deliveries, events, attempts, profile] = await Promise.all([
      itemIds.length
        ? db
            .from("order_item_deliveries")
            .select(
              "id,order_item_id,status,delivery_reference,available_at,delivered_at,environment,inventory_item_id,secure_payload",
            )
            .in("order_item_id", itemIds)
        : Promise.resolve({ data: [] as never[] }),
      db
        .from("order_events")
        .select("id,event_type,from_status,to_status,description,created_at")
        .eq("order_id", data.id)
        .order("created_at", { ascending: false })
        .limit(100),
      db
        .from("payment_attempts")
        .select(
          "id,method,amount_cents,status,external_reference,failure_reason,environment,created_at",
        )
        .eq("order_id", data.id)
        .order("created_at", { ascending: false })
        .limit(50),
      order.user_id
        ? db
            .from("profiles")
            .select("user_id,username,email,display_name,phone")
            .eq("user_id", order.user_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const { completeDelivery } = await import("@/lib/delivery-content");
    const itemById = new Map((items ?? []).map((i) => [i.id, i]));
    return {
      order,
      items: items ?? [],
      // Sinaliza entrega marcada como concluída sem dados completos vinculados; o conteúdo protegido nunca sai daqui.
      deliveries: (deliveries.data ?? []).map((d) => {
        const { secure_payload, ...rest } = d;
        const item = itemById.get(d.order_item_id);
        return {
          ...rest,
          incomplete:
            d.status === "delivered" &&
            !(item && completeDelivery(secure_payload, item.quantity ?? 1)),
        };
      }),
      events: events.data ?? [],
      attempts: attempts.data ?? [],
      customer: profile.data ?? null,
    };
  });

/* ---------------- Ações ---------------- */

export const changeOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(ORDER_STATUSES),
        reason: z.string().trim().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:write");
    const { data: order } = await db
      .from("orders")
      .select("id,status,payment_status")
      .eq("id", data.id)
      .maybeSingle();
    if (!order) throw new Error("Pedido não encontrado.");
    const preparation = await db
      .from("asaas_controlled_preparations")
      .select("order_id")
      .eq("order_id", data.id)
      .maybeSingle();
    if (preparation.error) throw new Error("Não foi possível conferir as proteções do pedido.");
    if (preparation.data)
      throw new Error(
        "Pedido controlado Asaas: use a preparação em Cobranças PIX, sem alterar a situação manualmente.",
      );
    if (["completed", "refunded"].includes(order.status) && data.status !== order.status) {
      throw new Error("Pedidos concluídos ou reembolsados não podem mudar de situação por aqui.");
    }
    const { error } = await db.from("orders").update({ status: data.status }).eq("id", data.id);
    if (error) throw new Error(error.message);
    await logEvent(db, data.id, "status", {
      from: order.status,
      to: data.status,
      description: data.reason ?? "Alteração manual pelo Admin",
      actor: context.userId,
    });
    await audit(
      db,
      context.userId,
      "order.status",
      data.id,
      { from: order.status, to: data.status },
      data.reason,
    );
    return { ok: true };
  });

/** Cancelamento com liberação das reservas do pedido. Não movimenta dinheiro real. */
export const cancelOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:write");
    const { data: order } = await db
      .from("orders")
      .select("id,status")
      .eq("id", data.id)
      .maybeSingle();
    if (!order) throw new Error("Pedido não encontrado.");
    const preparation = await db
      .from("asaas_controlled_preparations")
      .select("order_id")
      .eq("order_id", data.id)
      .maybeSingle();
    if (preparation.error) throw new Error("Não foi possível conferir as proteções do pedido.");
    if (preparation.data)
      throw new Error(
        "Cancele a preparação controlada em Cobranças PIX; nenhuma reserva será liberada por esta ação.",
      );
    if (["completed", "delivered", "refunded", "cancelled"].includes(order.status)) {
      throw new Error("Este pedido não pode mais ser cancelado.");
    }
    const { data: reservations } = await db
      .from("inventory_reservations")
      .select("inventory_item_id")
      .eq("order_id", data.id)
      .eq("status", "active");
    const itemIds = (reservations ?? []).map((r) => r.inventory_item_id);
    if (itemIds.length) {
      await db
        .from("inventory_reservations")
        .update({ status: "released" })
        .eq("order_id", data.id)
        .eq("status", "active");
      await db
        .from("inventory_items")
        .update({ status: "available", reserved_until: null })
        .in("id", itemIds)
        .eq("status", "reserved");
    }
    await db.from("orders").update({ status: "cancelled" }).eq("id", data.id);
    await logEvent(db, data.id, "cancel", {
      from: order.status,
      to: "cancelled",
      description: data.reason,
      actor: context.userId,
    });
    await audit(
      db,
      context.userId,
      "order.cancel",
      data.id,
      { released: itemIds.length },
      data.reason,
    );
    return { released: itemIds.length };
  });

/** Registro de reembolso. Apenas marca o pedido e a tentativa; nenhum estorno real é feito sem gateway configurado. */
export const registerRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const { data: order } = await db
      .from("orders")
      .select("id,status,payment_status,total_cents,payment_method,environment")
      .eq("id", data.id)
      .maybeSingle();
    if (!order) throw new Error("Pedido não encontrado.");
    if (order.payment_status !== "confirmed")
      throw new Error("Só é possível registrar reembolso de pedidos com pagamento confirmado.");
    await db
      .from("orders")
      .update({ status: "refunded", payment_status: "refunded" })
      .eq("id", data.id);
    await db.from("payment_attempts").insert({
      order_id: data.id,
      method: order.payment_method ?? "manual",
      amount_cents: order.total_cents,
      status: "refunded",
      failure_reason: null,
      environment: order.environment ?? "production",
    });
    await logEvent(db, data.id, "refund", {
      from: order.status,
      to: "refunded",
      description: data.reason,
      actor: context.userId,
    });
    await audit(
      db,
      context.userId,
      "order.refund",
      data.id,
      { amountCents: order.total_cents },
      data.reason,
    );
    return { ok: true };
  });

/* ---------------- Exportação ---------------- */

export const exportOrdersCsv = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ environment: z.enum(["all", "production", "sandbox"]).default("all") })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:read");
    let query = db
      .from("orders")
      .select(
        "order_number,status,payment_status,payment_method,total_cents,environment,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(5000);
    if (data.environment !== "all") query = query.eq("environment", data.environment);
    const { data: rows, error } = await query;
    if (error) throw new Error("Não foi possível exportar os pedidos.");
    const header = "pedido,situacao,pagamento,metodo,total_reais,ambiente,data";
    const lines = (rows ?? []).map((r) =>
      [
        r.order_number,
        r.status,
        r.payment_status,
        r.payment_method ?? "",
        (r.total_cents / 100).toFixed(2),
        r.environment,
        r.created_at,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    await audit(db, context.userId, "order.export", null, { rows: lines.length });
    return { csv: [header, ...lines].join("\n"), rows: lines.length };
  });

/* ---------------- Situação dos meios de pagamento ---------------- */

export const getPaymentStatusPanel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "orders:read");
    const [methods, webhooks] = await Promise.all([
      db
        .from("payment_methods")
        .select("id,name,code,enabled,gateway_configured,minimum_cents,maximum_cents")
        .order("sort_order"),
      db
        .from("payment_webhook_events")
        .select("id,provider,status,created_at")
        .order("created_at", { ascending: false })
        .limit(10),
    ]);
    return { methods: methods.data ?? [], webhooks: webhooks.data ?? [] };
  });

/* ---------------- Ativo entregue (leitura auditada) ---------------- */

/**
 * Revela os dados exatos da(s) unidade(s) vendida(s) em um item do pedido, a partir do
 * vínculo gravado na entrega (inventory_item_id / sold_order_item_id). Nunca procura outra
 * unidade do mesmo produto; sem vínculo comprovado, retorna "não identificada".
 */
export const revealOrderItemAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderItemId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:read");
    const { data: item } = await db
      .from("order_items")
      .select("id,order_id,product_id,product_name,quantity,total_cents")
      .eq("id", data.orderItemId)
      .maybeSingle();
    if (!item) throw new Error("Item não encontrado.");
    const [{ data: delivery }, { data: units }] = await Promise.all([
      db
        .from("order_item_deliveries")
        .select("id,status,delivered_at,environment,inventory_item_id,secure_payload")
        .eq("order_item_id", item.id)
        .maybeSingle(),
      db
        .from("inventory_items")
        .select(
          "id,status,product_id,delivered_at,secret_payload,batch_id,inventory_batches(label,status,environment)",
        )
        .eq("sold_order_item_id", item.id)
        .order("created_at"),
    ]);
    const str = (p: unknown) => {
      if (!p || typeof p !== "object") return null;
      const r = p as Record<string, unknown>;
      const v = r["value"] ?? r["credencial"];
      return typeof v === "string" ? v : null;
    };
    const linked = (units ?? []).filter((u) => u.product_id === item.product_id);
    const assets = linked.map((u) => ({
      inventoryItemId: u.id,
      status: u.status,
      deliveredAt: u.delivered_at,
      batchLabel: u.inventory_batches?.label ?? null,
      batchStatus: u.inventory_batches?.status ?? null,
      value: str(u.secret_payload),
    }));
    // Cópia gravada na entrega (preserva o conteúdo mesmo se o estoque for editado depois).
    const payload = delivery?.secure_payload as Record<string, unknown> | null;
    const snapUnits = Array.isArray(payload?.["units"])
      ? (payload!["units"] as unknown[]).map(str)
      : [];
    const snapshot = snapUnits.length ? snapUnits : [str(payload)].filter(Boolean);
    let problem: string | null = null;
    if (!delivery) problem = "Nenhuma entrega registrada para este item.";
    else if (!linked.length)
      problem =
        "Unidade não identificada: a entrega não tem unidade de estoque vinculada a este item.";
    else if (linked.length !== item.quantity)
      problem = `Unidade parcialmente identificada: ${linked.length} de ${item.quantity} unidades vinculadas.`;
    await audit(db, context.userId, "order.asset_reveal", item.order_id, {
      orderItemId: item.id,
      units: assets.map((a) => a.inventoryItemId),
    });
    return {
      item,
      problem,
      delivery: delivery
        ? {
            id: delivery.id,
            status: delivery.status,
            deliveredAt: delivery.delivered_at,
            environment: delivery.environment,
          }
        : null,
      assets,
      snapshot: snapshot as (string | null)[],
    };
  });
