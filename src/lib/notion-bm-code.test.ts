import { describe, expect, it } from "vitest";
import { extractBmCode } from "./notion-bm-code";

describe("extractBmCode", () => {
  it("reconhece P22103", () => {
    expect(extractBmCode("🇧🇷BM 2018 FRANCO 71K P22103 - 5 CONTAS + 2K DISPAROS🇧🇷")).toBe("P22103");
  });
  it("ignora valores como 71K e anos", () => {
    expect(extractBmCode("BM 2024 FRANCO 7,7K JD13103 - 5 CONTAS")).toBe("JD13103");
  });
  it("sem código retorna null", () => {
    expect(extractBmCode("BM 2023 FRANCO 1,5K SEM GASTOS - 5 CONTAS")).toBeNull();
  });
});
