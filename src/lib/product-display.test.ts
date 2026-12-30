import { describe, expect, it } from "vitest";
import { bestSellerPillLabels } from "./product-display";

describe("bestSellerPillLabels", () => {
  it("loja e relacionados sem Top não exibem o selo Destaque", () => {
    expect(bestSellerPillLabels({ curated: false, showHighlight: false, top: null })).toEqual({
      full: null,
      short: null,
    });
    expect(bestSellerPillLabels({ curated: false, showHighlight: false, top: undefined })).toEqual({
      full: null,
      short: null,
    });
  });

  it("Top salvo continua no card mesmo sem o rótulo Destaque", () => {
    expect(bestSellerPillLabels({ curated: false, showHighlight: false, top: 1 })).toEqual({
      full: "Top 1",
      short: "Top 1",
    });
  });

  it("Mais vendidos mantém exatamente os rótulos de antes", () => {
    expect(bestSellerPillLabels({ curated: true, showHighlight: true, top: null })).toEqual({
      full: "Mais vendido",
      short: "Mais vendido",
    });
    expect(bestSellerPillLabels({ curated: true, showHighlight: true, top: 3 })).toEqual({
      full: "Mais vendido · Top 3",
      short: "Top 3",
    });
  });

  it("com o rótulo ligado e sem Top, Destaque ocupa o lugar de sempre", () => {
    expect(bestSellerPillLabels({ curated: false, showHighlight: true, top: null })).toEqual({
      full: "Destaque",
      short: "Destaque",
    });
  });

  it("primeiro produto da lista de Mais vendidos ganha o selo discreto Mais vendido", () => {
    expect(
      bestSellerPillLabels({ curated: false, showHighlight: true, top: 1, first: true }),
    ).toEqual({ full: "Mais vendido · Top 1", short: "Top 1" });
    expect(
      bestSellerPillLabels({ curated: false, showHighlight: false, top: 1, first: true }),
    ).toEqual({ full: "Top 1", short: "Top 1" });
    expect(
      bestSellerPillLabels({ curated: false, showHighlight: true, top: null, first: true }),
    ).toEqual({ full: "Mais vendido", short: "Mais vendido" });
  });
});
