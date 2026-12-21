import { describe, expect, it } from "vitest";
import { clampQuantity, MAX_CART_QUANTITY } from "./cart-utils";

describe("limite de quantidade no carrinho", () => {
  it("limita ao estoque quando menor que o máximo", () => {
    expect(clampQuantity(10, 3)).toBe(3);
  });

  it("nunca permite menos que 1", () => {
    expect(clampQuantity(0, 16)).toBe(1);
    expect(clampQuantity(-5, 16)).toBe(1);
  });

  it("aceita quantidade válida dentro dos limites", () => {
    expect(clampQuantity(5, 16)).toBe(5);
  });

  it("sem estoque informado, aplica apenas o máximo", () => {
    expect(clampQuantity(50)).toBe(50);
    expect(clampQuantity(1001)).toBe(MAX_CART_QUANTITY);
  });

  it("sob encomenda ignora o estoque", () => {
    expect(clampQuantity(30, 0, true)).toBe(30);
    expect(clampQuantity(100, 2, true)).toBe(100);
    expect(clampQuantity(100, 2, false)).toBe(2);
  });
});
