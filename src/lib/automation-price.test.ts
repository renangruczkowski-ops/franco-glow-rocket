import { expect, it } from "vitest";
import { formatPrice, mapCatalog } from "./catalog";

it("shows the owner's automation price of 1499700 cents as R$ 14.997,00", () => {
  const product = mapCatalog({
    products: [
      {
        id: 280,
        category: "ferramentas-automacao",
        platform: "Automação",
        name: "Automação",
        description: "Licença",
        price_cents: 1499700,
        stock: 0,
        attributes: {},
      },
    ],
  }).products.at(0);
  expect(product?.price).toBe(14997);
  expect(formatPrice(product?.price ?? 0)).toBe("R$ 14.997,00");
});

it("keeps small prices without a thousands separator", () => {
  expect(formatPrice(149.97)).toBe("R$ 149,97");
  expect(formatPrice(1197)).toBe("R$ 1.197,00");
});
