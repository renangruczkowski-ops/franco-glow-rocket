import { describe, expect, it } from "vitest";
import { formatPrice, mapProduct } from "@/lib/catalog";
import { includesInstagramAndPage } from "@/lib/product-display";

/** BM "BM Antiga • 3 Contas de Anúncios + Instagram e Página" (#214): R$49 riscado, R$24,90 e economia de R$24,10. */
const BM280 = {
  id: 214,
  category: "facebook",
  platform: "facebook",
  name: "BM Antiga • 3 Contas de Anúncios + Instagram e Página",
  description: "🚀 BM antiga para sua estrutura de anúncios.",
  price_cents: 2490,
  compare_at_cents: 4900,
  stock: 10,
  attributes: { list: ["📦 Acompanha Instagram e página", "✅ BM antiga"] },
};

describe("BM280: Instagram e página junto ao preço", () => {
  it("o selo aparece porque o cadastro diz 'Acompanha Instagram e página'", () => {
    expect(includesInstagramAndPage({ attributes: ["📦 Acompanha Instagram e página"] })).toBe(
      true,
    );
    expect(includesInstagramAndPage({ attributes: ["📦 Acompanha Instagram e Pagina"] })).toBe(
      true,
    );
    expect(
      includesInstagramAndPage({
        attributes: ["✅ BM antiga", "📢 Possibilidade de criar 3 contas"],
      }),
    ).toBe(false);
  });

  it("preço vem com R$49 riscado (economia R$24,10)", () => {
    const product = mapProduct(BM280);
    expect(product.price).toBe(24.9);
    expect(product.originalPrice).toBe(49);
    expect(formatPrice(product.originalPrice! - product.price)).toBe("R$ 24,10");
  });

  it("produto sem preço original não mostra selo nem economia", () => {
    const plain = mapProduct({ ...BM280, id: 999, compare_at_cents: null });
    expect(plain.originalPrice).toBeNull();
  });
});
