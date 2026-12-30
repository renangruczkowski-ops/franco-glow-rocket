/** Regra de cupom para BMs com Gastos: aplicado sobre o total já com preço promocional. */
export type BmCouponRow = {
  code: string;
  active: boolean;
  discount_kind: string;
  discount_value: number;
  minimum_order_cents: number | null;
  maximum_discount_cents: number | null;
  eligibility_groups: string[] | null;
  starts_at: string | null;
  expires_at: string | null;
  restricted_user_id: string | null;
};
export type BmCouponResult =
  { ok: true; code: string; discountCents: number; label: string } | { ok: false; reason: string };

export function applyBmCoupon(
  c: BmCouponRow | null,
  subtotalCents: number,
  userId: string | null,
  now = Date.now(),
): BmCouponResult {
  if (!c || !c.active) return { ok: false, reason: "Cupom inválido ou inativo." };
  const groups = (c.eligibility_groups ?? []).map((g) => g.toLowerCase());
  if (!groups.some((g) => ["bms", "all", "todos"].includes(g)))
    return { ok: false, reason: "Este cupom não vale para BMs com Gastos." };
  if (c.restricted_user_id && c.restricted_user_id !== userId)
    return { ok: false, reason: "Este cupom não está disponível para esta conta." };
  if (c.starts_at && Date.parse(c.starts_at) > now)
    return { ok: false, reason: "Este cupom ainda não está valendo." };
  if (c.expires_at && Date.parse(c.expires_at) < now)
    return { ok: false, reason: "Este cupom expirou." };
  if (c.minimum_order_cents && subtotalCents < c.minimum_order_cents)
    return { ok: false, reason: "Pedido abaixo do mínimo para este cupom." };
  const pct = String(c.discount_kind).toLowerCase().startsWith("perc");
  let d = pct
    ? Math.floor((subtotalCents * Number(c.discount_value)) / 10000)
    : Number(c.discount_value);
  if (c.maximum_discount_cents) d = Math.min(d, Number(c.maximum_discount_cents));
  d = Math.max(0, Math.min(d, subtotalCents));
  if (d <= 0) return { ok: false, reason: "Este cupom não gera desconto neste pedido." };
  return {
    ok: true,
    code: c.code,
    discountCents: d,
    label: pct ? `${Number(c.discount_value) / 100}%` : "valor fixo",
  };
}
