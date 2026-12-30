import { describe, expect, it } from "vitest";
import { countRevenueCouponRedemptions } from "./finance-metrics";

describe("cupons usados", () => {
  it("conta só resgates de pedidos que entram na receita", () => {
    const r = [
      { order_id: "pago" },
      { order_id: "cancelado" },
      { order_id: "teste" },
      { order_id: null },
      { order_id: "pago2" },
    ];
    expect(countRevenueCouponRedemptions(r, ["pago", "pago2"])).toBe(2);
  });
});

import { walletTopupUsesSicoob } from "./pix-provider.server";
describe("recarga de carteira", () => {
  it("com Asaas oficial nunca usa Sicoob, mesmo liberado", () => {
    expect(walletTopupUsesSicoob("asaas", true)).toBe(false);
  });
  it("com Sicoob oficial usa Sicoob só se liberado", () => {
    expect(walletTopupUsesSicoob("sicoob", true)).toBe(true);
    expect(walletTopupUsesSicoob("sicoob", false)).toBe(false);
  });
});
