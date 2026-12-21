import { describe, expect, it } from "vitest";
import { mergeStorefrontMeta, readPartnership, readStorefrontMeta } from "@/lib/product-attributes";

describe("marca interna de sociedade", () => {
  it("reconhece apenas o valor exato 'sociedade'", () => {
    expect(readPartnership({ partnership: "sociedade" })).toBe(true);
    expect(readPartnership({ partnership: "Sociedade" })).toBe(false);
    expect(readPartnership({ partnership: "terceiros" })).toBe(false);
    expect(readPartnership({})).toBe(false);
    expect(readPartnership(null)).toBe(false);
    expect(readPartnership("sociedade")).toBe(false);
  });

  it("edições editoriais do produto preservam a marca de sociedade", () => {
    const before = { partnership: "sociedade", top: 3 };
    const next = mergeStorefrontMeta(before, { tag: "Oferta", list: [], rank: null, top: 1 });
    expect(readPartnership(next)).toBe(true);
    expect(readStorefrontMeta(next).top).toBe(1);
    expect(readStorefrontMeta(next).tag).toBe("Oferta");
  });
});
