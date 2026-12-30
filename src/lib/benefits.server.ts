/**
 * Benefícios da loja (servidor): desconto de Fornecedor e cupom (inclusive pessoal).
 * Nunca acumula: aplica apenas o MAIOR benefício. Preço-base do produto não é alterado.
 */
type Line = {
  product_id: number;
  total_cents: number;
  category_id: string | null;
  quantity?: number;
};
type Db = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export const SUPPLIER_ELIGIBLE_KEY = "supplier.eligible_category_ids";

export type BenefitResult = {
  discountCents: number;
  applied: null | "supplier" | "coupon";
  label: string | null;
  couponId: string | null;
  couponError: string | null;
  supplier: { bps: number; discountCents: number } | null;
  coupon: { code: string; bps: number | null; discountCents: number } | null;
  /** Desconto do cupom detalhado por item (regras por produto). */
  items: Array<{ product_id: number; quantity: number; discount_cents: number }> | null;
};

const sumEligible = (lines: Line[], cats: string[] | null) =>
  lines
    .filter((l) => cats === null || (l.category_id != null && cats.includes(l.category_id)))
    .reduce((s, l) => s + l.total_cents, 0);

export async function supplierEligibleCategories(db: Db): Promise<string[]> {
  const { data } = await db
    .from("site_settings")
    .select("value")
    .eq("key", SUPPLIER_ELIGIBLE_KEY)
    .maybeSingle();
  return Array.isArray(data?.value) ? (data.value as string[]) : [];
}

export async function computeBenefit(
  db: Db,
  userId: string,
  lines: Line[],
  couponCode?: string | null,
): Promise<BenefitResult> {
  const subtotal = lines.reduce((s, l) => s + l.total_cents, 0);
  const res: BenefitResult = {
    discountCents: 0,
    applied: null,
    label: null,
    couponId: null,
    couponError: null,
    supplier: null,
    coupon: null,
    items: null,
  };

  const { data: sp } = await db
    .from("supplier_profiles")
    .select("active,discount_basis_points")
    .eq("user_id", userId)
    .maybeSingle();
  if (sp?.active && sp.discount_basis_points > 0) {
    const cats = await supplierEligibleCategories(db);
    const base = sumEligible(lines, cats);
    res.supplier = {
      bps: sp.discount_basis_points,
      discountCents: Math.floor((base * sp.discount_basis_points) / 10000),
    };
  }

  const code = (couponCode ?? "").trim().toUpperCase();
  if (code) {
    const { data: c } = await db.from("coupons").select("*").ilike("code", code).maybeSingle();
    const now = Date.now();
    const deny = (m: string) => {
      res.couponError = m;
    };
    if (!c || !c.active) deny("Cupom inválido ou inativo.");
    else if (c.restricted_user_id && c.restricted_user_id !== userId)
      deny("Este cupom não está disponível para esta conta.");
    else if (c.starts_at && Date.parse(c.starts_at) > now)
      deny("Este cupom ainda não está válido.");
    else if (c.expires_at && Date.parse(c.expires_at) < now) deny("Este cupom expirou.");
    else {
      const [{ count: total }, { count: mine }] = await Promise.all([
        db
          .from("coupon_redemptions")
          .select("id, orders!inner(status)", { count: "exact", head: true })
          .eq("coupon_id", c.id)
          .not("orders.status", "in", "(cancelled,expired,failed)"),
        db
          .from("coupon_redemptions")
          .select("id, orders!inner(status)", { count: "exact", head: true })
          .eq("coupon_id", c.id)
          .eq("user_id", userId)
          .not("orders.status", "in", "(cancelled,expired,failed)"),
      ]);
      // Regras por produto (valor fixo por unidade) têm prioridade sobre o desconto genérico.
      const { data: rules } = await db
        .from("coupon_product_rules")
        .select("product_id,discount_cents_per_unit")
        .eq("coupon_id", c.id);
      const productRules = (rules ?? []) as Array<{
        product_id: number;
        discount_cents_per_unit: number;
      }>;
      const cats = productRules.length
        ? null
        : (c.eligible_category_ids ?? []).length
          ? (c.eligible_category_ids as string[])
          : null;
      const base = sumEligible(lines, cats);
      if (c.max_uses != null && (total ?? 0) >= c.max_uses)
        deny("Este cupom atingiu o limite de usos.");
      else if (c.max_uses_per_user != null && (mine ?? 0) >= c.max_uses_per_user)
        deny("Você já usou este cupom.");
      else if (c.minimum_order_cents && subtotal < c.minimum_order_cents)
        deny("Pedido abaixo do mínimo para este cupom.");
      else if (productRules.length) {
        const items = lines
          .map((l) => {
            const rule = productRules.find((r) => Number(r.product_id) === Number(l.product_id));
            if (!rule) return null;
            const qty = Math.max(1, Number(l.quantity ?? 1));
            return {
              product_id: l.product_id,
              quantity: qty,
              discount_cents: Math.min(l.total_cents, qty * Number(rule.discount_cents_per_unit)),
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null && x.discount_cents > 0);
        const d = items.reduce((s, x) => s + x.discount_cents, 0);
        if (d <= 0) deny("Este cupom não vale para os itens do carrinho.");
        else {
          res.coupon = { code: c.code, bps: null, discountCents: d };
          res.couponId = c.id;
          res.items = items;
        }
      } else if (base <= 0) deny("Este cupom não vale para os itens do carrinho.");
      else {
        let d =
          c.discount_kind === "percentage"
            ? Math.floor((base * Number(c.discount_value)) / 10000)
            : Math.min(base, Number(c.discount_value));
        if (c.maximum_discount_cents) d = Math.min(d, Number(c.maximum_discount_cents));
        res.coupon = {
          code: c.code,
          bps: c.discount_kind === "percentage" ? Number(c.discount_value) : null,
          discountCents: d,
        };
        res.couponId = c.id;
      }
    }
  }

  const s = res.supplier?.discountCents ?? 0;
  const k = res.coupon?.discountCents ?? 0;
  if (s <= 0 && k <= 0) {
    res.couponId = null;
    return res;
  }
  if (s >= k) {
    res.applied = "supplier";
    res.discountCents = Math.min(s, subtotal);
    res.couponId = null;
    res.items = null;
    res.label = `Desconto fornecedor (${(res.supplier!.bps / 100).toLocaleString("pt-BR")}%)`;
  } else {
    res.applied = "coupon";
    res.discountCents = Math.min(k, subtotal);
    res.label = `Cupom ${res.coupon!.code}${res.coupon!.bps ? ` (${(res.coupon!.bps / 100).toLocaleString("pt-BR")}%)` : ""}`;
  }
  return res;
}
