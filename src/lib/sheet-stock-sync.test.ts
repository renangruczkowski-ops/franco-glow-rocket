import { describe, expect, it } from "vitest";
import { numberSheetRows } from "./sheet-stock-sync.server";

describe("numeração do estoque na planilha da dona", () => {
  it("numera de 1 até N só as BMS à venda, na ordem da planilha", () => {
    const rows = [2, 3, 4, 5, 6, 7, 8, 11, 12].map((row) => ({ row, available: true }));
    const { available, cells } = numberSheetRows(rows);
    expect(available.length).toBe(9);
    expect(cells.find((c) => c.row === 2)?.value).toBe(1);
    expect(cells.find((c) => c.row === 11)?.value).toBe(8);
    expect(cells.find((c) => c.row === 12)?.value).toBe(9);
  });

  it("quando uma vende, a linha perde o número e as de baixo sobem", () => {
    const rows = [
      { row: 2, available: true },
      { row: 3, available: false },
      { row: 4, available: true },
    ];
    const { cells } = numberSheetRows(rows);
    expect(cells).toEqual([
      { row: 2, value: 1 },
      { row: 3, value: "" },
      { row: 4, value: 2 },
    ]);
  });

  it("linha numerada antes e que saiu da planilha do site fica sem número", () => {
    const { cells } = numberSheetRows([{ row: 2, available: true }], [2, 5]);
    expect(cells).toEqual([
      { row: 2, value: 1 },
      { row: 5, value: "" },
    ]);
  });
});

import { situationText } from "./sheet-stock-sync.server";
import { saleSheetText } from "./invite-link-age";

describe("colunas separadas na planilha da dona", () => {
  it("situação separa disponível, vendido e pausada", () => {
    expect(situationText("available")).toBe("🟢 Disponível");
    expect(situationText("sold")).toBe("🔴 Vendido");
    expect(situationText("disabled")).toBe("⏸️ Pausada");
  });
  it("coluna Venda traz pedido e horário de São Paulo", () => {
    expect(saleSheetText(163, "2026-11-24T13:30:00Z")).toBe("Pedido #163 · 24/11 às 10:30");
  });
});

import { SHEET_COLUMNS } from "./sheet-stock-sync.server";

describe("ordem das colunas definida pela dona", () => {
  it("Observação fica na J e o Total disponível na K", () => {
    expect(SHEET_COLUMNS.note.col).toBe("J");
    expect(SHEET_COLUMNS.total.col).toBe("K");
  });
});
