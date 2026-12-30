import { describe, expect, it } from "vitest";
import {
  assertViewRead,
  isViewStorePath,
  requestViewId,
  VIEW_HEADER,
} from "./storefront-view-policy";
describe("customer storefront read-only policy", () => {
  for (const name of [
    "toggleFavorite",
    "prepareBmCheckout",
    "previewBmCheckout",
    "createCheckoutOrder",
    "createPixCharge",
    "applyCoupon",
    "markNotificationRead",
    "reserveInventory",
    "updateCustomerProfile",
  ]) {
    it(`blocks direct ${name} writes and disguised GET calls`, () => {
      expect(() => assertViewRead("POST", name, true)).toThrow("somente leitura");
      expect(() => assertViewRead("GET", name, true)).toThrow("somente leitura");
    });
  }
  it("allows existing safe public catalog reads", () => {
    expect(() => assertViewRead("GET", "getStorefrontCatalog", true)).not.toThrow();
  });
  it("never exposes private unit or admin reads through store context", () => {
    expect(() => assertViewRead("GET", "revealMyAsset", true)).toThrow();
    expect(() => assertViewRead("GET", "adminListProducts", true)).toThrow();
    expect(() => assertViewRead("GET", "getCustomerPortalView", true)).toThrow();
  });
  it("denies checkout and cart direct links while allowing detail paths", () => {
    expect(isViewStorePath("/bms-com-gastos/checkout")).toBe(false);
    expect(isViewStorePath("/bms-com-gastos/carrinho")).toBe(false);
    expect(isViewStorePath("/produto/279")).toBe(true);
  });
  it("detects view context from same-origin referer when header is omitted", () => {
    const request = new Request("https://franco.test/api/action", {
      headers: { referer: "https://franco.test/produto/279?francoView=fictional-customer" },
    });
    expect(requestViewId(request)).toBe("fictional-customer");
  });
  it("normal customer requests remain outside view mode", () => {
    expect(requestViewId(new Request("https://franco.test/api/action"))).toBeNull();
  });
  it("does not accept an external referrer identity", () => {
    expect(
      requestViewId(
        new Request("https://franco.test/api/action", {
          headers: { referer: "https://other.test/?francoView=forged" },
        }),
      ),
    ).toBeNull();
  });
  it("recognizes explicit mode even for direct API attempts", () => {
    expect(
      requestViewId(
        new Request("https://franco.test/api/action", {
          headers: { [VIEW_HEADER]: "fictional-customer" },
        }),
      ),
    ).toBe("fictional-customer");
  });
});
