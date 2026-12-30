import { describe, expect, it } from "vitest";
import { computeBenefit } from "./benefits.server";

const RAGNAR = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const BM = "cat-bm";
const PROXY = "cat-proxy";

function fakeDb(opts: {
  supplier?: Record<string, { active: boolean; discount_basis_points: number }>;
  eligible?: string[];
  coupon?: Record<string, unknown> | null;
  rules?: Array<{ product_id: number; discount_cents_per_unit: number }>;
}) {
  return {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const q: any = {
        // eslint-disable-line @typescript-eslint/no-explicit-any
        select: () => q,
        eq: (k: string, v: unknown) => {
          filters[k] = v;
          return q;
        },
        ilike: () => q,
        not: () => q,
        maybeSingle: async () => {
          if (table === "supplier_profiles")
            return { data: opts.supplier?.[filters["user_id"] as string] ?? null };
          if (table === "site_settings") return { data: { value: opts.eligible ?? [] } };
          if (table === "coupons") return { data: opts.coupon ?? null };
          return { data: null };
        },
        then: (r: (v: unknown) => void) =>
          r(table === "coupon_product_rules" ? { data: opts.rules ?? [] } : { count: 0 }),
      };
      return q;
    },
  };
}
const coupon = {
  id: "c1",
  code: "RAGNAR10",
  active: true,
  restricted_user_id: RAGNAR,
  discount_kind: "percentage",
  discount_value: 1000,
  eligible_category_ids: [],
  max_uses: null,
  max_uses_per_user: 1000,
  minimum_order_cents: 0,
  maximum_discount_cents: null,
  starts_at: null,
  expires_at: null,
};
const lines = [{ product_id: 1, total_cents: 100000, category_id: BM }];

describe("HWGO10 exclusivo — Perfil Antigo #279", () => {
  const HWGO = "660a12ba-58c3-4b24-805c-7d030e6f1a35";
  const hwgoCoupon = {
    ...coupon,
    code: "HWGO10",
    restricted_user_id: HWGO,
    discount_kind: "fixed",
    discount_value: 0,
    max_uses_per_user: 1000,
  };
  const rules = [{ product_id: 279, discount_cents_per_unit: 2990 }];
  it("R$79,90 vira R$50,00 para o cliente indicado", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: hwgoCoupon, rules }),
      HWGO,
      [{ product_id: 279, total_cents: 7990, category_id: BM, quantity: 1 }],
      "hwgo10",
    );
    expect(r.applied).toBe("coupon");
    expect(7990 - r.discountCents).toBe(5000);
  });
  it("duas unidades custam R$100,00", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: hwgoCoupon, rules }),
      HWGO,
      [{ product_id: 279, total_cents: 15980, category_id: BM, quantity: 2 }],
      "HWGO10",
    );
    expect(15980 - r.discountCents).toBe(10000);
  });
  it("não libera o desconto a outra conta", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: hwgoCoupon, rules }),
      OTHER,
      [{ product_id: 279, total_cents: 7990, category_id: BM, quantity: 1 }],
      "HWGO10",
    );
    expect(r.discountCents).toBe(0);
    expect(r.couponError).toBeTruthy();
  });
  it("não dá desconto a outro produto", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: hwgoCoupon, rules }),
      HWGO,
      [{ product_id: 278, total_cents: 250, category_id: BM, quantity: 1 }],
      "HWGO10",
    );
    expect(r.discountCents).toBe(0);
    expect(r.couponError).toBeTruthy();
  });
});

describe("benefícios", () => {
  it("A: conta normal sem desconto", async () => {
    const r = await computeBenefit(fakeDb({}), OTHER, lines);
    expect(r.discountCents).toBe(0);
  });
  it("C: fornecedor 10% em categoria elegível → R$ 1.000 vira R$ 900", async () => {
    const r = await computeBenefit(
      fakeDb({
        supplier: { [RAGNAR]: { active: true, discount_basis_points: 1000 } },
        eligible: [BM],
      }),
      RAGNAR,
      lines,
    );
    expect(r.discountCents).toBe(10000);
    expect(r.applied).toBe("supplier");
  });
  it("D: produto não elegível → sem desconto", async () => {
    const r = await computeBenefit(
      fakeDb({
        supplier: { [RAGNAR]: { active: true, discount_basis_points: 1000 } },
        eligible: [BM],
      }),
      RAGNAR,
      [{ product_id: 2, total_cents: 5000, category_id: PROXY }],
    );
    expect(r.discountCents).toBe(0);
  });
  it("E: Ragnar usa RAGNAR10", async () => {
    const r = await computeBenefit(fakeDb({ coupon }), RAGNAR, lines, "ragnar10");
    expect(r.applied).toBe("coupon");
    expect(r.discountCents).toBe(10000);
  });
  it("F: outra conta → recusado", async () => {
    const r = await computeBenefit(fakeDb({ coupon }), OTHER, lines, "RAGNAR10");
    expect(r.couponError).toBe("Este cupom não está disponível para esta conta.");
    expect(r.discountCents).toBe(0);
  });
  it("G: fornecedor 10% + RAGNAR10 → não acumula (10%, não 20%)", async () => {
    const r = await computeBenefit(
      fakeDb({
        coupon,
        supplier: { [RAGNAR]: { active: true, discount_basis_points: 1000 } },
        eligible: [BM],
      }),
      RAGNAR,
      lines,
      "RAGNAR10",
    );
    expect(r.discountCents).toBe(10000);
  });
  it("H: benefício desativado → sem desconto", async () => {
    const r = await computeBenefit(
      fakeDb({
        supplier: { [RAGNAR]: { active: false, discount_basis_points: 1000 } },
        eligible: [BM],
      }),
      RAGNAR,
      lines,
    );
    expect(r.discountCents).toBe(0);
  });
  it("cupom inativo → recusado", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: { ...coupon, active: false } }),
      RAGNAR,
      lines,
      "RAGNAR10",
    );
    expect(r.couponError).toBeTruthy();
  });

  const ragnarRules = [
    { product_id: 213, discount_cents_per_unit: 5000 },
    { product_id: 214, discount_cents_per_unit: 700 },
  ];
  const fixedCoupon = { ...coupon, discount_kind: "fixed", discount_value: 0 };
  it("RAGNAR10 por produto: 1× ID 213 → R$ 147,00 vira R$ 97,00", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: fixedCoupon, rules: ragnarRules }),
      RAGNAR,
      [{ product_id: 213, total_cents: 14700, category_id: BM, quantity: 1 }],
      "RAGNAR10",
    );
    expect(r.discountCents).toBe(5000);
    expect(r.applied).toBe("coupon");
  });
  it("RAGNAR10 por produto: 1× ID 214 → R$ 24,90 vira R$ 17,90", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: fixedCoupon, rules: ragnarRules }),
      RAGNAR,
      [{ product_id: 214, total_cents: 2490, category_id: BM, quantity: 1 }],
      "RAGNAR10",
    );
    expect(r.discountCents).toBe(700);
  });
  it("RAGNAR10 por produto: 1 de cada → subtotal 171,90, desconto 57,00, total 114,90", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: fixedCoupon, rules: ragnarRules }),
      RAGNAR,
      [
        { product_id: 213, total_cents: 14700, category_id: BM, quantity: 1 },
        { product_id: 214, total_cents: 2490, category_id: BM, quantity: 1 },
      ],
      "RAGNAR10",
    );
    expect(r.discountCents).toBe(5700);
    expect(17190 - r.discountCents).toBe(11490);
    expect(r.items).toEqual([
      { product_id: 213, quantity: 1, discount_cents: 5000 },
      { product_id: 214, quantity: 1, discount_cents: 700 },
    ]);
  });
  it("RAGNAR10 por produto: 3× ID 213 → desconto proporcional R$ 150,00", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: fixedCoupon, rules: ragnarRules }),
      RAGNAR,
      [{ product_id: 213, total_cents: 44100, category_id: BM, quantity: 3 }],
      "RAGNAR10",
    );
    expect(r.discountCents).toBe(15000);
  });
  it("RAGNAR10 por produto: carrinho misto só desconta os IDs 213/214", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: fixedCoupon, rules: ragnarRules }),
      RAGNAR,
      [
        { product_id: 213, total_cents: 14700, category_id: BM, quantity: 1 },
        { product_id: 999, total_cents: 5000, category_id: BM, quantity: 1 },
      ],
      "RAGNAR10",
    );
    expect(r.discountCents).toBe(5000);
  });
  it("RAGNAR10 por produto: carrinho sem os produtos → recusado", async () => {
    const r = await computeBenefit(
      fakeDb({ coupon: fixedCoupon, rules: ragnarRules }),
      RAGNAR,
      [{ product_id: 999, total_cents: 5000, category_id: BM, quantity: 1 }],
      "RAGNAR10",
    );
    expect(r.couponError).toBe("Este cupom não vale para os itens do carrinho.");
  });
  it("RAGNAR10 por produto + fornecedor: vale o maior, sem acumular", async () => {
    // Fornecedor 10% em 1×213 = R$ 14,70; cupom = R$ 50,00 → cupom vence.
    const r = await computeBenefit(
      fakeDb({
        coupon: fixedCoupon,
        rules: ragnarRules,
        supplier: { [RAGNAR]: { active: true, discount_basis_points: 1000 } },
        eligible: [BM],
      }),
      RAGNAR,
      [{ product_id: 213, total_cents: 14700, category_id: BM, quantity: 1 }],
      "RAGNAR10",
    );
    expect(r.discountCents).toBe(5000);
    expect(r.applied).toBe("coupon");
  });
});
