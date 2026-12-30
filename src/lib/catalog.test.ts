import { describe, expect, it } from "vitest";
import { filterProducts, findProduct, mapCatalog, relatedProducts } from "@/lib/catalog";
import { reconcileCart } from "@/lib/cart-utils";

const raw = {
  categories: [
    { slug: "facebook", name: "Facebook BM", description: "Perfis", icon_key: "facebook" },
    { slug: "proxy", name: "Proxies", description: null, icon_key: null },
  ],
  products: [
    {
      id: 1,
      category: "facebook",
      platform: "Facebook",
      name: "Perfil aquecido",
      description: "Perfil — Com 2FA · Cookies. Entrega.",
      price_cents: 8990,
      stock: 3,
      attributes: {},
    },
    {
      id: 2,
      category: "facebook",
      platform: "Meta",
      name: "BM verificada",
      description: "BM",
      price_cents: 24990,
      stock: 0,
      attributes: { tag: "Verificada", list: ["Verificada"], rank: 500 },
    },
    {
      id: 3,
      category: "proxy",
      platform: "Proxy",
      name: "Proxy residencial",
      description: "Proxy",
      price_cents: 3990,
      stock: 12,
      attributes: { rank: 100 },
    },
  ],
};

describe("catálogo do banco", () => {
  it("retains existing hosted relative artwork without allowing arbitrary relative URLs", () => {
    const item = raw.products[0];
    if (!item) throw new Error("fixture missing");
    const mapped = mapCatalog({
      products: [
        {
          ...item,
          gallery: ["/__l5e/assets-v1/example/photo.jpg", "//unsafe.invalid/photo", "/other"],
        },
      ],
    });
    expect(mapped.products.at(0)?.gallery).toEqual(["/__l5e/assets-v1/example/photo.jpg"]);
  });
  it("prioritizes Perfil Real Antigo without inventing a Top or displacing numbered Tops", () => {
    const item = raw.products[0];
    if (!item) throw new Error("fixture missing");
    const products = mapCatalog({
      products: [
        { ...item, id: 279 },
        { ...item, id: 280, attributes: { top: 1 as const } },
        { ...item, id: 281, attributes: { rank: 900 } },
      ],
    }).products;
    expect(filterProducts(products, {}).map((p) => p.id)).toEqual([280, 279, 281]);
    expect(products.find((p) => p.id === 279)?.top).toBeUndefined();
  });
  const { products, categories } = mapCatalog(raw);
  it("converte centavos, tag, atributos e categorias", () => {
    expect(products[0]!.price).toBe(89.9);
    expect(products[0]!.attributes).toEqual(["Com 2FA", "Cookies"]);
    expect(products[0]!.tag).toBe("Facebook");
    expect(products[1]!.tag).toBe("Verificada");
    expect(categories[0]!.name).toBe("Facebook BM");
  });
  it("filtra por categoria, busca, estoque e ordena", () => {
    expect(filterProducts(products, { category: "facebook" }).map((p) => p.id)).toEqual([2, 1]);
    expect(filterProducts(products, { inStock: true }).map((p) => p.id)).toEqual([3, 1]);
    expect(filterProducts(products, { query: "proxy" }).map((p) => p.id)).toEqual([3]);
    expect(filterProducts(products, { sort: "preco-asc" }).map((p) => p.id)).toEqual([3, 1, 2]);
  });
  it("produto inexistente/inativo não é encontrado (404)", () => {
    expect(findProduct(products, 999)).toBeUndefined();
    expect(mapCatalog({ products: [], categories: [] }).products).toHaveLength(0);
  });
  it("relacionados só da mesma categoria, sem o próprio", () => {
    expect(relatedProducts(products, products[0]!).map((p) => p.id)).toEqual([2]);
  });
  it("carrinho adota o preço do servidor e remove itens inativos ou sem estoque", () => {
    const stale = [
      { product: { ...products[0]!, price: 10 }, quantity: 5 },
      { product: products[2]!, quantity: 1 },
      { product: products[1]!, quantity: 1 },
    ];
    const updated = new Map([
      [1, { ...products[0]!, price: 99.9 }],
      [2, products[1]!],
    ]);
    const next = reconcileCart(stale, updated);
    expect(next).toHaveLength(1);
    expect(next[0]!.product.price).toBe(99.9);
    expect(next[0]!.quantity).toBe(3);
  });
});

import {
  featured as featuredV,
  mapCatalog as mapV,
  resolveCategory as resolveV,
} from "@/lib/catalog";
describe("visibilidade e disponibilidade", () => {
  const cat = mapV({
    categories: [
      { slug: "novo", name: "Novo", description: null, icon_key: null, aliases: ["antigo"] },
    ],
    products: [
      {
        id: 1,
        category: "novo",
        platform: "X",
        name: "A",
        description: "",
        price_cents: 100,
        stock: 5,
        attributes: null,
        available: false,
      },
      {
        id: 2,
        category: "novo",
        platform: "X",
        name: "B",
        description: "",
        price_cents: 100,
        stock: 5,
        attributes: null,
      },
    ],
  });
  it("indisponível não entra em vitrines e fica sem estoque comprável", () => {
    expect(featuredV(cat.products).map((p) => p.id)).toEqual([2]);
    expect(cat.products[0]!.stock).toBe(0);
  });
  it("slug antigo de categoria resolve para o atual", () => {
    expect(resolveV(cat.categories, "antigo")).toBe("novo");
  });
});

describe("ordem dos Tops", () => {
  const mk = (id: number, top: number | null, rank: number) => ({
    id,
    category: "bm",
    platform: "BM",
    name: `P${id}`,
    description: "x",
    price_cents: 1000,
    stock: 5,
    attributes: (top ? { rank, top } : { rank }) as never,
  });
  const { products } = mapCatalog({
    categories: [{ slug: "bm", name: "BM", description: null, icon_key: null }],
    products: [
      mk(1, 1, 10),
      mk(2, null, 900),
      mk(3, 3, 50),
      mk(4, 4, 40),
      mk(5, null, 800),
      mk(6, 5, 30),
      mk(7, 2, 20),
    ],
  });
  it("na loja, Top 1 a 5 aparecem primeiro e em sequência", () => {
    expect(
      filterProducts(products, {})
        .map((p) => p.id)
        .slice(0, 5),
    ).toEqual([1, 7, 3, 4, 6]);
  });
  it("nas recomendações, os Tops também seguem 1, 2, 3...", () => {
    expect(
      relatedProducts(products, products[1]!)
        .map((p) => p.id)
        .slice(0, 5),
    ).toEqual([1, 7, 3, 4, 6]);
  });
});
