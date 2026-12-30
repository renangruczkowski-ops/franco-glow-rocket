import { describe, expect, it } from "vitest";
import { resolveAuthDestination } from "./auth-destination";

describe("authenticated return destination", () => {
  it("returns to the BMs showcase after administrator login", () => {
    expect(resolveAuthDestination("/bms-com-gastos")).toBe("/bms-com-gastos");
  });
  it("preserves a BM detail destination", () => {
    expect(resolveAuthDestination("/bms-com-gastos/bm-ficticia")).toBe(
      "/bms-com-gastos/bm-ficticia",
    );
  });
  it.each(["//external.invalid", "/admin-falso", "/proxy-falso", "/admin\\external", null])(
    "rejects unsafe or unsupported destination %s",
    (path) => {
      expect(resolveAuthDestination(path)).toBe("/dashboard");
    },
  );
});
