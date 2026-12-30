import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { unitIdentity } from "@/lib/delivery-replacement";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Itens entregues de um pedido do próprio cliente. O dono é conferido no servidor. */
export const getMyOrderDeliveries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { readOrderDeliveries } = await import("@/lib/order-delivery.server");
    return readOrderDeliveries(data.orderId, context.userId);
  });

/** Compra de teste do cliente: só produtos "[TESTE]", sem cobrança; confirma e entrega o item fictício. */
export const payQaTestOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ productId: z.number().int().positive(), idempotencyKey: z.string().uuid() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // Modo teste é exclusivo da equipe (Admin / Super Admin).
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: roles } = await db
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .in("role", ["admin", "super_admin"]);
    if (!(roles ?? []).length) throw new Error("Modo teste disponível só para administradores.");
    const rpc = db.rpc.bind(db) as unknown as (
      n: string,
      a: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
    const { data: orderId, error } = await rpc("qa_customer_test_order_service", {
      _user: context.userId,
      _product_id: data.productId,
      _idempotency_key: `qa-customer:${data.idempotencyKey}`,
    });
    if (error)
      throw new Error(
        error.message.includes("ONLY_TEST")
          ? "Só produtos de teste."
          : error.message.includes("UNAVAILABLE")
            ? "Produto de teste indisponível."
            : "Não foi possível criar o pedido de teste.",
      );
    const id = String(orderId);
    const { data: att } = await db
      .from("payment_attempts")
      .select("amount_cents")
      .eq("external_reference", `qa:${id}`)
      .single();
    const { data: result, error: e2 } = await db.rpc("pix_confirm_order_service", {
      _order_id: id,
      _reference: `qa:${id}`,
      _received_cents: att?.amount_cents ?? 0,
      _provider_status: "QA_TESTE",
    });
    if (e2) throw new Error("Pedido criado, mas a entrega de teste falhou. Sem estoque de teste?");
    return { orderId: id, result: String(result) };
  });

/**
 * Minhas compras → "Ver produto": unidades entregues separadas em campos.
 * Dono, pagamento confirmado e entrega válida são conferidos a cada chamada; nunca retoma ou reenvia entrega.
 * Campos protegidos e conteúdo não identificado saem mascarados; o valor só vem por revealMyUnitField.
 */
async function ownedUnits(orderId: string, userId: string) {
  const { readOrderDeliveries } = await import("@/lib/order-delivery.server");
  const { unitFields, parseFormat, parseSnapshot } = await import("@/lib/customer-units");
  const r = await readOrderDeliveries(orderId, userId, { resume: false });
  if (!r.allowed) return null;
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const pids = [...new Set(r.items.map((i) => i.productId).filter((x): x is number => x != null))];
  const { data: fmts } = pids.length
    ? await db
        .from("product_delivery_formats")
        .select("product_id,separator,unit_separator,unit_type,version,fields,confirmed")
        .in("product_id", pids)
    : { data: [] };
  const fm = new Map((fmts ?? []).map((f) => [f.product_id, parseFormat(f)]));
  // A cópia do formato gravada na entrega tem prioridade: mudanças futuras no formato não reinterpretam entregas antigas.
  const formatOf = (it: (typeof r.items)[number]) =>
    parseSnapshot(it.formatSnapshot) ??
    (it.productId != null ? (fm.get(it.productId) ?? null) : null);
  return {
    order: r.order,
    items: r.items.map((it) => ({
      ...it,
      format: formatOf(it),
      parsed: (it.units ?? []).map((raw) => ({ raw, fields: unitFields(raw, formatOf(it)) })),
    })),
  };
}

export const getMyOrderUnits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await ownedUnits(data.orderId, context.userId);
    if (!r) throw new Error("Pedido não encontrado.");
    return {
      order: r.order,
      items: r.items.map((it) => ({
        orderItemId: it.orderItemId,
        productName: it.productName,
        status: it.status,
        deliveredAt: it.deliveredAt,
        quantity: it.quantity,
        units: it.parsed.map(({ fields }) =>
          fields
            ? {
                structured: true as const,
                fields: fields.map((x) => ({
                  label: x.label,
                  secret: x.secret,
                  value: x.secret ? null : x.value,
                })),
              }
            : { structured: false as const, fields: [] },
        ),
      })),
    };
  });

/** Página "Ver produto": somente as unidades de UM item (produto) do pedido do próprio cliente. */
export const getMyOrderItemUnits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ orderId: z.string().uuid(), orderItemId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const r = await ownedUnits(data.orderId, context.userId);
    if (!r) throw new Error("Pedido não encontrado.");
    const it = r.items.find((i) => i.orderItemId === data.orderItemId);
    // Todo produto é digital: nenhum item é excluído pela classificação de entrega.
    if (!it) throw new Error("Produto não encontrado neste pedido.");
    const ready = r.order.paymentStatus === "confirmed" && it.status === "delivered";
    return {
      order: r.order,
      item: {
        orderItemId: it.orderItemId,
        productName: it.productName,
        status: it.status,
        deliveredAt: it.deliveredAt,
        quantity: it.quantity,
        ready,
        inconsistent: it.inconsistent,
        expiredUnits: ready ? (it.replacement?.expired ?? []) : [],
        isReplacement: ready && Boolean(it.replacement),
        replacedCount: ready
          ? (it.replacement?.units.filter((u) => u.status === "replacement").length ?? 0)
          : 0,
        replacedAt: ready ? (it.replacement?.replacedAt ?? null) : null,
        // Só ID e nome públicos de cada BM (nunca os links): mostram qual unidade é reposição e qual ela substitui.
        unitInfo:
          ready && it.replacement
            ? it.replacement.units.map((u) => ({
                index: u.index,
                status: u.status,
                ...unitIdentity(u.value),
                replaces: u.replaces,
              }))
            : [],
        // Metadados de apresentação do formato usado na entrega (sem valores): orientam separadores, tipo e colunas.
        format: it.format
          ? {
              separator: it.format.separator,
              unitSeparator: it.format.unitSeparator ?? null,
              unitType: it.format.unitType ?? null,
              version: it.format.version ?? null,
              fields: it.format.fields.map((f) => ({ label: f.label, kind: f.kind ?? "text" })),
            }
          : null,
        units: ready
          ? it.parsed.map(({ fields }) =>
              fields
                ? {
                    structured: true as const,
                    fields: fields.map((x) => ({
                      label: x.label,
                      secret: x.secret,
                      value: x.secret ? null : x.value,
                    })),
                  }
                : { structured: false as const, fields: [] },
            )
          : [],
      },
    };
  });

export const revealMyUnitField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        orderId: z.string().uuid(),
        orderItemId: z.string().uuid(),
        unit: z.number().int().min(0).max(999),
        label: z.string().min(1).max(40),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const r = await ownedUnits(data.orderId, context.userId);
    const it = r?.items.find((i) => i.orderItemId === data.orderItemId);
    const u =
      r && r.order.paymentStatus === "confirmed" && it?.status === "delivered"
        ? it.parsed[data.unit]
        : undefined;
    // "Conteúdo original" devolve a linha bruta da unidade (estruturada ou não), sempre após conferir o dono.
    const f =
      u && data.label === "Conteúdo original"
        ? { value: u.raw }
        : u?.fields?.find((x) => x.label === data.label);
    if (!f) throw new Error("Dado não disponível para esta conta.");
    return { value: f.value };
  });
