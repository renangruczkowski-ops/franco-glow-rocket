import { describe, expect, it } from "vitest";
import { applyBmCoupon, type BmCouponRow } from "./bm-coupon";

const FRANCO5: BmCouponRow = {
  code: "FRANCO5",
  active: true,
  discount_kind: "percentage",
  discount_value: 500,
  minimum_order_cents: 0,
  maximum_discount_cents: null,
  eligibility_groups: ["bms"],
  starts_at: "2026-10-25T00:00:00-03:00",
  expires_at: "2026-10-31T23:59:59-03:00",
  restricted_user_id: null,
};
const during = Date.parse("2026-10-27T12:00:00-03:00");

describe("FRANCO5 em BMs com Gastos", () => {
  it("dá 5% sobre o preço promocional (R$ 897 → desconto R$ 44,85)", () => {
    expect(applyBmCoupon(FRANCO5, 89700, null, during)).toMatchObject({
      ok: true,
      discountCents: 4485,
    });
  });
  it("recusa depois de 31/10 às 23:59", () => {
    expect(applyBmCoupon(FRANCO5, 89700, null, Date.parse("2026-11-01T00:00:01-03:00")).ok).toBe(
      false,
    );
  });
  it("recusa cupom que não é de BMs (ex.: AMORIM10 de ativos)", () => {
    expect(
      applyBmCoupon({ ...FRANCO5, eligibility_groups: ["ativos"] }, 89700, null, during).ok,
    ).toBe(false);
  });
});
