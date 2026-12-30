import { describe, expect, it } from "vitest";
import { completeDelivery, deliveryValue } from "./delivery-content";

describe("digital delivery content", () => {
  it("reads canonical and documented legacy credentials without exposing metadata", () => {
    expect(deliveryValue({ value: "fictional unit" })).toBe("fictional unit");
    expect(deliveryValue({ credencial: "fictional legacy", teste: true })).toBe("fictional legacy");
    expect(deliveryValue({ message: "placeholder", token: "internal" })).toBeNull();
    expect(deliveryValue({ value: "  " })).toBeNull();
    expect(
      deliveryValue({ value: null, credencial: "must not override canonical value" }),
    ).toBeNull();
  });
  it("requires all purchased units", () => {
    expect(completeDelivery({ value: "one" }, 1)).toBe(true);
    expect(completeDelivery({ value: "one" }, 0)).toBe(false);
    expect(completeDelivery({ value: "one" }, 2)).toBe(false);
    expect(
      completeDelivery({ value: "one and two", units: [{ value: "one" }, { value: "two" }] }, 2),
    ).toBe(true);
    expect(completeDelivery({ value: "one", units: [{ value: "one" }, {}] }, 2)).toBe(false);
  });
});
