/**
 * Regras únicas de receita usadas pelo Financeiro e pelo Painel do Admin.
 * Receita = pedidos de Produção com pagamento confirmado, não cancelados e sem
 * marca de compra de teste; cada pedido conta uma vez; estornos de Produção
 * vinculados ao pedido são descontados.
 */
export type RevenueOrder = {
  id: string;
  created_at: string;
  total_cents: number | null;
  discount_cents?: number | null;
  payment_status: string | null;
  status?: string | null;
  environment?: string | null;
  benefit_snapshot?: unknown;
  /** Preenchido por annotateTestOrders: conta da equipe/teste ou produto de teste. */
  test_reason?: string | null;
};
export type RefundEntry = { reference_id: string | null; real_amount_cents: number | null };

/** Conta de teste: equipe (qualquer papel administrativo), conta QA marcada ou nome de teste. */
export function isTestAccount(a: {
  username?: string | null;
  is_qa_account?: boolean | null;
  staff?: boolean;
}) {
  if (a.staff || a.is_qa_account) return true;
  const u = (a.username ?? "").toLowerCase();
  // Contas confirmadas pelo dono (24/out/2026): gmh2811 = teste; atend.francocontingencia = equipe.
  if (u === "gmh2811" || u === "atend.francocontingencia") return true;
  return /^qa[._-]|^qaobj|teste|testes/.test(u);
}

/** Produto de teste: marcado como sandbox ou com nome de teste ([TESTE], TST, teste, sandbox). */
export function isTestProduct(p: { name?: string | null; is_sandbox?: boolean | null }) {
  if (p.is_sandbox) return true;
  return /\[teste\]|test|tst|sandbox/i.test(p.name ?? "");
}

export function isTestOrder(order: Pick<RevenueOrder, "benefit_snapshot" | "test_reason">) {
  if (order.test_reason) return true;
  const snap = (order.benefit_snapshot ?? {}) as Record<string, unknown>;
  // Brinde do atendimento (pedido de R$ 0 criado como cortesia) não é venda.
  return (
    snap["test_purchase"] === true ||
    snap["paid_with"] === "sandbox_wallet" ||
    snap["courtesy"] === true
  );
}

export function isRealPaidOrder(order: RevenueOrder) {
  return (
    (order.environment ?? "production") === "production" &&
    order.payment_status === "confirmed" &&
    order.status !== "cancelled" &&
    !isTestOrder(order)
  );
}

/** Pedidos reais pagos (sem repetição) e receita líquida de estornos. */
export function summarizeRevenue(orders: RevenueOrder[], refunds: RefundEntry[] = []) {
  const seen = new Map<string, RevenueOrder>();
  for (const o of orders) if (isRealPaidOrder(o) && !seen.has(o.id)) seen.set(o.id, o);
  const paid = [...seen.values()];
  const refundBy = new Map<string, number>();
  for (const r of refunds) {
    if (!r.reference_id || !seen.has(r.reference_id)) continue;
    refundBy.set(
      r.reference_id,
      (refundBy.get(r.reference_id) ?? 0) + Math.abs(Number(r.real_amount_cents ?? 0)),
    );
  }
  const net = (o: RevenueOrder) =>
    Math.max(0, Number(o.total_cents ?? 0) - (refundBy.get(o.id) ?? 0));
  const revenueCents = paid.reduce((s, o) => s + net(o), 0);
  return {
    paid,
    net,
    revenueCents,
    refundCents: [...refundBy.values()].reduce((s, v) => s + v, 0),
    discountCents: paid.reduce((s, o) => s + Number(o.discount_cents ?? 0), 0),
    paidOrders: paid.length,
    averageTicketCents: paid.length ? Math.round(revenueCents / paid.length) : 0,
  };
}

/** Cupons usados: conta só resgates cujo pedido entra na receita (mesma regra de isRealPaidOrder). */
export function countRevenueCouponRedemptions(
  redemptions: Array<{ order_id: string | null }>,
  paidOrderIds: Iterable<string>,
) {
  const ids = new Set(paidOrderIds);
  return redemptions.filter((r) => r.order_id !== null && ids.has(r.order_id)).length;
}
