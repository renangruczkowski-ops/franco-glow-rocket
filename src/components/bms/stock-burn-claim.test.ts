import { describe, expect, it } from "vitest";
import { STOCK_BURN_MAX_OFF } from "./stock-burn";

// O anúncio da Queima de Estoque promete um desconto único e deve continuar sendo
// um desconto de verdade: um valor acima de 100% (ex.: 210%) não existe e engana quem compra.
describe("desconto anunciado na Queima de Estoque", () => {
  it("promete um desconto possível, nunca acima de 100%", () => {
    expect(STOCK_BURN_MAX_OFF).toBeGreaterThan(0);
    expect(STOCK_BURN_MAX_OFF).toBeLessThanOrEqual(100);
  });
});
