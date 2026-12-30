import { describe, expect, it } from "vitest";
import { mapCatalog } from "./catalog";
import {
  mergeStorefrontMeta,
  readStorefrontMeta,
  storefrontMetaSchema,
} from "./product-attributes";
import { selectBestSellers } from "./best-seller-selection";
import { PRODUCT_TOPS } from "./product-tops";

const meta = { tag: "", list: [], rank: null };
const product = (id: number, attributes: Record<string, unknown>, available = true) => ({
  id,
  name: `Item ${id}`,
  category: "bm",
  platform: "BM",
  description: "",
  price_cents: 100,
  stock: 1,
  attributes,
  available,
});

describe("Tops editoriais — sem rede ou gravações hospedadas", () => {
  it("coloca o Perfil 2010-2024 imediatamente depois dos Tops, mesmo com outros destaques configurados", () => {
    const catalog = mapCatalog({
      products: [product(1, { top: 2 }), product(2, { top: 1 }), product(3, {}), product(279, {})],
    });
    expect(selectBestSellers(catalog.products, "3,1,2", 12).items.map((p) => p.id)).toEqual([
      2, 1, 279, 3,
    ]);
    expect(catalog.products.find((p) => p.id === 279)?.top).toBeUndefined();
  });
  for (const top of PRODUCT_TOPS) {
    it(`salva e relê a escolha Top ${top} no catálogo`, () => {
      const validated = storefrontMetaSchema.parse({ ...meta, top });
      const attributes = mergeStorefrontMeta({ private_ref: "preservada" }, validated);
      expect(readStorefrontMeta(attributes).top).toBe(top);
      expect(attributes["private_ref"]).toBe("preservada");
      const catalog = mapCatalog({ products: [product(10, attributes)] });
      expect(selectBestSellers(catalog.products, "", 8).items[0]?.top).toBe(top);
    });
  }
  it("permite mais produtos no mesmo Top e ordena os três grupos", () => {
    const catalog = mapCatalog({
      products: [
        product(1, { top: 3 }),
        product(2, { top: 1 }),
        product(3, { top: 2 }),
        product(4, { top: 1 }),
      ],
    });
    const items = selectBestSellers(catalog.products, "1,2,3,4", 8).items;
    expect(items.map((p) => p.id)).toEqual([2, 4, 3, 1]);
    expect(items.map((p) => p.top)).toEqual([1, 1, 2, 3]);
  });
  it("sem Top não ganha selo automático nem elimina o produto da vitrine", () => {
    const attrs = mergeStorefrontMeta({ top: 1 }, { ...meta, top: null });
    const catalog = mapCatalog({ products: [product(1, attrs), product(2, {})] });
    expect(selectBestSellers(catalog.products, "", 8).items.map((p) => p.top)).toEqual([
      null,
      undefined,
    ]);
  });
  it("salvar um cadastro legado sem mudar o Top preserva sua configuração", () => {
    expect(mergeStorefrontMeta({ top: 2 }, meta)["top"]).toBe(2);
    const catalog = mapCatalog({
      products: [product(1, {}), product(2, {}), product(3, {}), product(4, {})],
    });
    expect(selectBestSellers(catalog.products, "4,2,1,3", 8).items.map((p) => p.top)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
  it("não inclui produto indisponível nos Tops", () => {
    const catalog = mapCatalog({
      products: [product(1, { top: 1 }, false), product(2, { top: 2 })],
    });
    expect(selectBestSellers(catalog.products, "1,2,2", 8).items.map((p) => p.id)).toEqual([2]);
  });
  it("recusa posições fora dos dez Tops", () => {
    for (const top of [0, 11, -1, 1.5, "1"])
      expect(storefrontMetaSchema.safeParse({ ...meta, top }).success).toBe(false);
  });
  it("Top 10 aparece antes de produtos sem Top sem atribuir nada aos demais", () => {
    const catalog = mapCatalog({
      products: [
        product(1, {}),
        product(2, { top: 10 }),
        product(3, { top: 4 }),
        product(4, { top: null }),
      ],
    });
    const before = structuredClone(catalog.products);
    const selected = selectBestSellers(catalog.products, "", 12).items;
    expect(selected.map((p) => p.id)).toEqual([3, 2, 1, 4]);
    expect(selected.map((p) => p.top)).toEqual([4, 10, undefined, null]);
    expect(catalog.products).toEqual(before);
  });
});
