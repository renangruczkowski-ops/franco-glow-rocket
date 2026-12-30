import { describe, expect, it } from "vitest";
import { offerPresentation } from "./offer-presentation";
import type { BmStockItem } from "@/lib/bm-stock";
const item = (patch: Partial<BmStockItem> = {}) =>
  ({
    title: "BM híbrida",
    info: "",
    details: {},
    category: null,
    price_cents: 10000,
    promo_price_cents: null,
    ...patch,
  }) as BmStockItem;
describe("offer classifications", () => {
  it("never assigns stock burn to an unclassified product", () => {
    expect(offerPresentation(item()).burn).toBe(false);
    expect(offerPresentation(item({ info: "🔥PROMOÇÃO QUEIMA ESTOQUE" })).burn).toBe(true);
    expect(offerPresentation(item({ info: "Queima de estoque" })).promotion).toBe(true);
  });
  it("does not infer hybrid from title, cycle or debt", () => {
    expect(
      offerPresentation(
        item({
          details: { accounts: [{ code: "CA01", created: true, cycle: "Híbrida", debt: 10 }] },
        }),
      ).hybrid,
    ).toBe(false);
    expect(
      offerPresentation(
        item({ details: { accounts: [{ code: "CA01", created: true, hybrid: true }] } }),
      ).hybrid,
    ).toBe(true);
  });
});
