import { describe, expect, it } from "vitest";
import { computeBenefit } from "./benefits.server";
import { evaluateCoupon } from "./proxy-checkout.server";

const BRUNO = "550525c2-a7ef-45bc-a2c4-d9d6664cb58c";
const OUTRO = "00000000-0000-0000-0000-000000000001";
const FACEBOOK = "b18d5f56-024f-4d04-bc98-01f60f9b9414";
const PROXY = "7e144c3b-b1c1-42c5-9cab-d8d19acfa74e";
const coupon = {
  id: "c-amorim",
  code: "AMORIM10",
  active: true,
  discount_kind: "percentage",
  discount_value: 1000,
  eligibility_groups: ["ativos"],
  eligible_category_ids: [FACEBOOK, "outras"],
  max_uses: null,
  max_uses_per_user: 2147483647,
  maximum_discount_cents: null,
  minimum_order_cents: 0,
  restricted_user_id: BRUNO,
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
      maybeSingle: async () => ({ data: table === "coupons" ? coupon : null }),
      then: (r: any) => r(table === "coupon_product_rules" ? { data: [] } : { data: [], count: 0 }),
    };
    return b;
  };
  return { from: q } as any;
}

describe("AMORIM10", () => {
  it("dá 10% em ativo para o Bruno", async () => {
    const r = await computeBenefit(
      fakeDb(),
      BRUNO,
      [{ product_id: 1, total_cents: 14700, category_id: FACEBOOK }],
      "amorim10",
    );
    expect(r.applied).toBe("coupon");
    expect(r.discountCents).toBe(1470);
  });
  it("não desconta item de proxy", async () => {
    const r = await computeBenefit(
      fakeDb(),
      BRUNO,
      [{ product_id: 2, total_cents: 1990, category_id: PROXY }],
      "AMORIM10",
    );
    expect(r.discountCents).toBe(0);
    expect(r.couponError).toBe("Este cupom não vale para os itens do carrinho.");
  });
  it("recusa em outra conta", async () => {
    const r = await computeBenefit(
      fakeDb(),
      OUTRO,
      [{ product_id: 1, total_cents: 14700, category_id: FACEBOOK }],
      "AMORIM10",
    );
    expect(r.discountCents).toBe(0);
    expect(r.couponError).toBe("Este cupom não está disponível para esta conta.");
  });
  it("recusa na compra de proxies, mesmo para o Bruno", async () => {
    expect((await evaluateCoupon(fakeDb(), "AMORIM10", 1990, BRUNO)).ok).toBe(false);
  });
  it("recusa na compra de proxies para outra conta", async () => {
    expect((await evaluateCoupon(fakeDb(), "AMORIM10", 1990, OUTRO)).ok).toBe(false);
  });
  it("nenhum cupom vale para Proxy, mesmo marcado para todos (AMORIM15)", async () => {
    coupon.code = "AMORIM15";
    coupon.discount_value = 1500;
    coupon.eligibility_groups = ["all"];
    const r = await evaluateCoupon(fakeDb(), "AMORIM15", 12450, BRUNO);
    coupon.code = "AMORIM10";
    coupon.discount_value = 1000;
    coupon.eligibility_groups = ["ativos"];
    expect(r).toEqual({ ok: false, reason: "Cupons não valem para Proxy." });
  });
  it("AMORIM5 dá 5% na Proxy só para o Bruno", async () => {
    coupon.code = "AMORIM5";
    coupon.discount_value = 500;
    coupon.eligibility_groups = ["proxy"];
    const r = await evaluateCoupon(fakeDb(), "AMORIM5", 12450, BRUNO);
    const outro = await evaluateCoupon(fakeDb(), "AMORIM5", 12450, OUTRO);
    coupon.code = "AMORIM10";
    coupon.discount_value = 1000;
    coupon.eligibility_groups = ["ativos"];
    expect(r).toMatchObject({ ok: true, discountCents: 622 });
    expect(outro.ok).toBe(false);
  });
});
