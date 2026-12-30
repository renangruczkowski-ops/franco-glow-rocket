import { describe, expect, it } from "vitest";
import { computeBenefit } from "./benefits.server";
import { evaluateCoupon } from "./proxy-checkout.server";

const BMPRO = "e18ab5ab-9869-4f11-bf9b-72748863d535";
const OUTRO = "00000000-0000-0000-0000-000000000001";
const coupon = {
  id: "c-bmpro",
  code: "BMPRO",
  active: true,
  discount_kind: "fixed",
  discount_value: 0,
  eligibility_groups: [],
  eligible_category_ids: [],
  max_uses: null,
  max_uses_per_user: 1000,
  maximum_discount_cents: null,
  minimum_order_cents: 0,
  restricted_user_id: BMPRO,
  starts_at: null,
  expires_at: null,
};

// Banco falso em memória: nada é lido ou gravado no banco real.
function fakeDb() {
  const q = (table: string) => {
    const b: any = {
      select: () => b,
      eq: () => b,
      ilike: () => b,
      not: () => b,
      in: () => b,
      maybeSingle: async () => ({
        data:
          table === "coupons"
            ? coupon
            : table === "supplier_profiles"
              ? { active: true, discount_basis_points: 0 }
              : null,
      }),
      then: (r: any) =>
        r(
          table === "coupon_product_rules"
            ? { data: [{ product_id: 279, discount_cents_per_unit: 3000 }] }
            : { data: [], count: 0 },
        ),
    };
    return b;
  };
  return { from: q } as any;
}

describe("BMPRO", () => {
  it("deixa o #279 a R$49,90 por unidade para a BM Pro", async () => {
    const r = await computeBenefit(
      fakeDb(),
      BMPRO,
      [{ product_id: 279, total_cents: 7990 * 3, category_id: null, quantity: 3 }],
      "bmpro",
    );
    expect(r.applied).toBe("coupon");
    expect(7990 * 3 - r.discountCents).toBe(4990 * 3);
  });
  it("não vale em outro produto", async () => {
    const r = await computeBenefit(
      fakeDb(),
      BMPRO,
      [{ product_id: 222, total_cents: 14989, category_id: null, quantity: 1 }],
      "BMPRO",
    );
    expect(r.discountCents).toBe(0);
  });
  it("recusa em outra conta", async () => {
    const r = await computeBenefit(
      fakeDb(),
      OUTRO,
      [{ product_id: 279, total_cents: 7990, category_id: null, quantity: 1 }],
      "BMPRO",
    );
    expect(r.discountCents).toBe(0);
    expect(r.couponError).toBe("Este cupom não está disponível para esta conta.");
  });
  it("recusa na compra de proxies", async () => {
    expect((await evaluateCoupon(fakeDb(), "BMPRO", 1990, BMPRO)).ok).toBe(false);
  });
});
