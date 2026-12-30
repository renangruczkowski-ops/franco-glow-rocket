import { afterEach, describe, expect, it, vi } from "vitest";
import { productPricePreview } from "./product-price-preview";
afterEach(() => vi.unstubAllEnvs());
describe("productPricePreview", () => {
  it("risca o preço original só quando cadastrado e maior", () => {
    expect(productPricePreview({ price: 147, originalPrice: 197 })).toEqual({
      original: 197,
      displayed: 147,
    });
    expect(productPricePreview({ price: 147, originalPrice: 100 }).original).toBeNull();
    expect(productPricePreview({ price: 147 }).original).toBeNull();
  });
  it("mostra os exemplos apenas nos dois produtos e preserva o preço cobrado", () => {
    vi.stubEnv("DEV", true);
    expect(productPricePreview({ id: 213, price: 147 })).toEqual({ original: 197, displayed: 147 });
    expect(productPricePreview({ id: 214, price: 24.9 })).toEqual({
      original: 39.9,
      displayed: 24.9,
    });
    expect(productPricePreview({ id: 228, price: 147 }).original).toBeNull();
    expect(productPricePreview({ id: 213, price: 150 }).original).toBeNull();
    expect(productPricePreview({ id: 213, price: 147, originalPrice: 180 }).original).toBe(180);
  });
  it("mostra a simulação no preview compilado, não só no servidor local", () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("MODE", "development");
    expect(productPricePreview({ id: 213, price: 147 })).toEqual({ original: 197, displayed: 147 });
    expect(productPricePreview({ id: 214, price: 24.9 })).toEqual({
      original: 39.9,
      displayed: 24.9,
    });
  });
  it("não publica os preços originais simulados", () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("MODE", "production");
    expect(productPricePreview({ id: 213, price: 147 }).original).toBeNull();
    expect(productPricePreview({ id: 214, price: 24.9 }).original).toBeNull();
    expect(productPricePreview({ id: 213, price: 147, originalPrice: 197 }).original).toBe(197);
  });
});
