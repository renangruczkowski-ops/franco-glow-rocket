/**
 * Criação do pedido do checkout (servidor). Preços e estoque sempre recalculados aqui.
 * Usado pela criação isolada do pedido e pela chamada única "pedido + PIX".
 */
export type CheckoutItems = {
  idempotencyKey: string;
  items: Array<{ productId: number; quantity: number }>;
  couponCode?: string | undefined;
};

export async function createCheckoutOrderCore(
  context: { supabase: unknown; userId: string },
  data: CheckoutItems,
  method: "pix" | "binance_pay" | "wallet" = "pix",
) {
  const { assertPurchaseIdentity } = await import("@/lib/identity.server");
  await assertPurchaseIdentity(context.userId);
  const { pixProvider, checkoutPixAllowed } = await import("@/lib/pix-provider.server");
  // Instagram Franco (#278): PIX sempre pelo Sicoob (sem taxa), independente do provedor geral.
  const { SICOOB_ONLY_PRODUCT_IDS } = await import("@/lib/pix-routing");
  const supplierMod = await import("@/lib/clonezin.server");
  const { supabaseAdmin: settingsDb } = await import("@/integrations/supabase/client.server");
  const sicoobOnly =
    data.items.some((i) => SICOOB_ONLY_PRODUCT_IDS.includes(i.productId)) ||
    (await supplierMod
      .sicoobOnlyFor(
        settingsDb,
        data.items.map((i) => i.productId),
      )
      .catch(() => false));
  const provider: "sicoob" | "asaas" | "binance" | "wallet" =
    method === "binance_pay"
      ? "binance"
      : method === "wallet"
        ? "wallet"
        : sicoobOnly
          ? "sicoob"
          : await pixProvider();
  if (method === "wallet") {
    // Pagamento com saldo: liberado só para Super Admin (validado aqui e de novo no banco).
    const { data: isSuper } = await (
      context.supabase as { rpc: (f: string, a: unknown) => Promise<{ data: unknown }> }
    ).rpc("has_role", { _user_id: context.userId, _role: "super_admin" });
    if (isSuper !== true) throw new Error("Pagamento com saldo ainda não está liberado.");
  } else if (method === "binance_pay") {
    const { binanceAvailability } = await import("@/lib/binance.server");
    if (!(await binanceAvailability()).ready)
      throw new Error("Pagamento com Binance ainda não está liberado.");
  } else if (!(await checkoutPixAllowed(context, provider as "sicoob" | "asaas")))
    throw new Error("Pagamento por PIX ainda não está liberado.");
  let environment: "production" | "sandbox" = "production";
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const key = `checkout:${context.userId}:${data.idempotencyKey}`;
  const ids = [...new Set(data.items.map((i) => i.productId))];
  // Libera antes as unidades presas em PIX vencido (3 min), para não recusar a compra à toa.
  const { releaseExpiredPixOrders } = await import("@/lib/sicoob.server");
  await Promise.race([releaseExpiredPixOrders(), new Promise((r) => setTimeout(r, 4000))]);
  // Pedido anterior (idempotência) e produtos em paralelo: um ida-e-volta a menos.
  const [{ data: prior }, { data: products }] = await Promise.all([
    db.from("orders").select("id,user_id").eq("idempotency_key", key).maybeSingle(),
    db
      .from("products")
      .select(
        "id,name,price_cents,stock,active,visible,archived_at,delivery_type,category_id,is_sandbox",
      )
      .in("id", ids),
  ]);
  if (prior) {
    if (prior.user_id !== context.userId) throw new Error("Pedido inválido.");
    return { orderId: prior.id, totalCents: null as number | null };
  }
  // Compra de teste: só Super Admin com saldo; produtos sandbox (ocultos) geram pedido sandbox. Nunca mistura com reais.
  const sandboxFlags = (products ?? []).map((p) => p.is_sandbox === true);
  if (sandboxFlags.some(Boolean)) {
    if (method !== "wallet")
      throw new Error("Produto de teste só pode ser pago com saldo de teste.");
    if (sandboxFlags.some((f) => !f) || (products ?? []).length !== ids.length)
      throw new Error("Não misture produtos de teste com produtos reais no mesmo pedido.");
    environment = "sandbox";
  }
  const { isMadeToOrder, isWhatsappOrder, quantityUnitPriceCents } =
    await import("@/lib/quantity-discounts");
  if (data.items.some((item) => isWhatsappOrder(item.productId)))
    throw new Error("Este serviço é pedido pelo WhatsApp do atendimento, não pelo site.");
  const lines = data.items.map((item) => {
    const p = (products ?? []).find((r) => r.id === item.productId);
    const mto = p ? isMadeToOrder(p.id) : false;
    if (!p || !p.active || (!p.visible && !p.is_sandbox) || p.archived_at || p.price_cents <= 0)
      throw new Error("Um item do carrinho ficou indisponível. Atualize a página.");
    // Sob encomenda: compra liberada mesmo sem estoque — entrega manual no atendimento.
    if (!mto && p.stock < item.quantity)
      throw new Error("Um item do carrinho ficou indisponível. Atualize a página.");
    const unitPriceCents = quantityUnitPriceCents(p.id, item.quantity, p.price_cents);
    return {
      product_id: p.id,
      product_name: p.name,
      quantity: item.quantity,
      unit_price_cents: unitPriceCents,
      total_cents: unitPriceCents * item.quantity,
      category_id: (p.category_id as string | null) ?? null,
    };
  });
  // Produtos de fornecedor: nada é comprado aqui. Usa unidades já no estoque se houver; senão a compra
  // no fornecedor acontece só depois do pagamento confirmado (fulfillSupplierOrder).
  const supplierLines = lines.filter((l) =>
    supplierMod.SUPPLIER_PRODUCT_IDS.includes(l.product_id),
  );
  const subtotal = lines.reduce((s, l) => s + l.total_cents, 0);
  // Benefício (fornecedor ou cupom) recalculado aqui: nunca confia no valor da tela; nunca acumula.
  const { computeBenefit } = await import("@/lib/benefits.server");
  const benefit = await computeBenefit(db, context.userId, lines, data.couponCode);
  if (data.couponCode && benefit.couponError) throw new Error(benefit.couponError);
  const total = subtotal - benefit.discountCents;
  if (total <= 0) throw new Error("Valor do pedido inválido.");
  // Asaas recusa PIX abaixo de R$ 5,00: bloqueia ANTES de criar pedido, reserva ou cobrança.
  if (method === "pix" && provider === "asaas" && total < 500)
    throw new Error("O valor mínimo para pagamento por PIX é R$ 5,00.");
  const snapshot = {
    provider,
    benefit: benefit.applied
      ? {
          applied: benefit.applied,
          label: benefit.label,
          original_cents: subtotal,
          discount_cents: benefit.discountCents,
          final_cents: total,
          supplier_bps: benefit.supplier?.bps ?? null,
          coupon: benefit.coupon?.code ?? null,
          items: benefit.items ?? null,
        }
      : null,
  };
  const { data: order, error } = await db
    .from("orders")
    .insert({
      user_id: context.userId,
      status: "awaiting_payment",
      payment_status: "pending",
      subtotal_cents: subtotal,
      discount_cents: benefit.discountCents,
      total_cents: total,
      coupon_id: benefit.applied === "coupon" ? benefit.couponId : null,
      payment_method: method,
      environment,
      idempotency_key: key,
      benefit_snapshot: snapshot as never,
    })
    .select("id")
    .single();
  if (error || !order) throw new Error("Não foi possível criar o pedido.");
  if (benefit.applied === "coupon" && benefit.couponId)
    await db.from("coupon_redemptions").insert({
      coupon_id: benefit.couponId,
      user_id: context.userId,
      order_id: order.id,
      discount_cents: benefit.discountCents,
    });
  if (benefit.applied)
    await db.from("order_events").insert({
      order_id: order.id,
      event_type: "benefit_applied",
      description: `${benefit.label}: original ${subtotal} · desconto ${benefit.discountCents} · final ${total} (centavos).`,
      actor_user_id: context.userId,
    });
  const { error: itemsError } = await db
    .from("order_items")
    .insert(lines.map(({ category_id: _c, ...l }) => ({ ...l, order_id: order.id })));
  if (itemsError) {
    await db.from("orders").update({ status: "cancelled" }).eq("id", order.id);
    throw new Error("Não foi possível criar o pedido.");
  }
  // Reserva as unidades pelo tempo da cobrança. Asaas: a reserva só é liberada pela rotina depois que o Asaas
  // confirmar que a cobrança não aceita mais pagamento (30 min é só a rede de segurança). Sem estoque, nada é cobrado.
  // Entrega automática sempre que houver unidades para o produto; só quando faltam unidades é que um produto
  // sob encomenda fica sem reserva e passa a ter entrega manual, na retirada do atendimento.
  const { productsNeedingReservation } = await import("@/lib/delivery-reservation");
  const digitalProductIds = new Set(
    (products ?? []).filter((p) => p.delivery_type === "digital_stock").map((p) => p.id),
  );
  const manualIds = [...digitalProductIds].filter((id) => isMadeToOrder(id));
  const unitsByProduct = new Map<number, number>();
  if (manualIds.length) {
    const { data: activeBatches } = await db
      .from("inventory_batches")
      .select("id, product_id")
      .in("product_id", manualIds)
      .eq("status", "active")
      .eq("environment", environment);
    const batchIds = (activeBatches ?? []).map((b) => b.id);
    if (batchIds.length) {
      const { data: freeUnits } = await db
        .from("inventory_items")
        .select("product_id")
        .in("batch_id", batchIds)
        .eq("status", "available");
      for (const u of freeUnits ?? [])
        unitsByProduct.set(u.product_id, (unitsByProduct.get(u.product_id) ?? 0) + 1);
    }
  }
  const digital = productsNeedingReservation(lines, digitalProductIds, unitsByProduct);
  for (const l of supplierLines) {
    const { count } = await db
      .from("inventory_items")
      .select("id", { count: "exact", head: true })
      .eq("product_id", l.product_id)
      .eq("status", "available");
    if ((count ?? 0) < l.quantity) digital.delete(l.product_id);
  }
  for (const l of lines.filter((l) => digital.has(l.product_id))) {
    const r = await db.rpc("reserve_inventory_items_service", {
      p_product_id: l.product_id,
      p_quantity: l.quantity,
      p_order_id: order.id,
      p_minutes: provider === "asaas" ? 30 : provider === "binance" ? 20 : 4,
    });
    if (r.error) {
      const { data: held } = await db
        .from("inventory_reservations")
        .select("inventory_item_id")
        .eq("order_id", order.id)
        .eq("status", "active");
      const heldIds = (held ?? []).map((x) => x.inventory_item_id);
      if (heldIds.length) {
        await db
          .from("inventory_reservations")
          .update({ status: "expired" })
          .in("inventory_item_id", heldIds);
        await db
          .from("inventory_items")
          .update({ status: "available", reserved_until: null })
          .in("id", heldIds)
          .eq("status", "reserved");
      }
      await db.from("orders").update({ status: "cancelled" }).eq("id", order.id);
      throw new Error("Um item do carrinho ficou sem estoque. Atualize a página.");
    }
  }
  for (const l of supplierLines)
    await supplierMod.syncSupplierStock(db, l.product_id).catch(() => null);
  await db.from("order_events").insert({
    order_id: order.id,
    event_type: "created",
    to_status: "awaiting_payment",
    description:
      provider === "wallet"
        ? "Pedido criado no checkout (saldo da carteira)."
        : provider === "binance"
          ? "Pedido criado no checkout (Binance Pay USDT)."
          : `Pedido criado no checkout (PIX ${provider === "asaas" ? "Asaas" : "Sicoob"}).`,
    actor_user_id: context.userId,
  });
  return { orderId: order.id, totalCents: total as number | null };
}
