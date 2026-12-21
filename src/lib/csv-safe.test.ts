import { describe, expect, it } from "vitest";
import { csvCell, csvRow } from "@/lib/csv-safe";

describe("csvCell", () => {
  it("escapa aspas e protege o separador", () => {
    expect(csvCell('BM "Drop"')).toBe('"BM ""Drop"""');
    expect(csvCell("a,b")).toBe('"a,b"');
  });

  it("neutraliza o que a planilha calcularia como fórmula", () => {
    expect(csvCell("=1+1")).toBe("\"'=1+1\"");
    expect(csvCell("+1+1")).toBe("\"'+1+1\"");
    expect(csvCell("@=1+1")).toBe("\"'@=1+1\"");
    expect(csvCell("-cmd|calc")).toBe("\"'-cmd|calc\"");
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
  });

  it("preserva valores comuns, inclusive números negativos", () => {
    expect(csvCell("Instagram Franco")).toBe('"Instagram Franco"');
    expect(csvCell(-397)).toBe('"-397"');
    expect(csvCell("-1.234,56")).toBe('"-1.234,56"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
    expect(csvCell(new Date("2026-10-30T19:00:00Z"))).toMatch(/^"Fri Oct 30 2026/);
  });
});

describe("csvRow", () => {
  it("monta a linha com todas as células protegidas", () => {
    expect(csvRow(["30/10/2026", "=1+1", "BM 2K"])).toBe('"30/10/2026","\'=1+1","BM 2K"');
  });
});
