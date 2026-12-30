import { describe, expect, it } from "vitest";
import { COURTESY_DEFAULT_REASON, courtesyOf } from "./courtesy";

describe("courtesyOf", () => {
  it("reconhece o brinde e devolve o motivo e o pedido de origem", () => {
    expect(
      courtesyOf({
        provider: "courtesy",
        courtesy: true,
        courtesy_for_order: 159,
        reason: "Pedido de desculpas pela demora",
      }),
    ).toEqual({ reason: "Pedido de desculpas pela demora", forOrder: 159 });
  });
  it("pedido pago comum não é brinde", () => {
    expect(courtesyOf({ provider: "asaas", benefit: null })).toBeNull();
    expect(courtesyOf(null)).toBeNull();
  });
  it("brinde sem motivo gravado mostra o motivo padrão", () => {
    expect(courtesyOf({ courtesy: true })?.reason).toBe(COURTESY_DEFAULT_REASON);
  });
});
