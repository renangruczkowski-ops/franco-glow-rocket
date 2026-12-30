import { describe, expect, it } from "vitest";
import {
  duplicateIdErrors,
  isValidHttpUrl,
  normalizeSpreadsheetText,
  parseFormattedText,
  validateCells,
  validateGridRows,
  type ImportFormat,
} from "@/lib/inventory-format";

const BM: ImportFormat = {
  separator: " - ",
  unitSeparator: "###",
  fields: [
    { label: "ID da BM", required: true },
    { label: "Nome da BM", required: true },
    { label: "Link 1", required: true, kind: "link" },
    { label: "Link 2", required: true, kind: "link" },
  ],
};

const ok = (id: string, nome = "Unidade") =>
  `${id} - ${nome} - https://example.com/${id}/1 - https://example.com/${id}/2`;

describe("parseFormattedText (BM)", () => {
  it("lê quatro unidades separadas por ### preservando valores", () => {
    const raw = [
      ok("ID001", "Nome A"),
      "###",
      ok("ID002", "Nome B"),
      "###",
      ok("ID003"),
      "###",
      ok("ID004"),
    ].join("\n");
    const r = parseFormattedText(raw, BM);
    expect(r.invalid).toEqual([]);
    expect(r.units.map((u) => u.value)).toEqual([
      ok("ID001", "Nome A"),
      ok("ID002", "Nome B"),
      ok("ID003"),
      ok("ID004"),
    ]);
    expect(r.units[0]!.cells).toEqual([
      "ID001",
      "Nome A",
      "https://example.com/ID001/1",
      "https://example.com/ID001/2",
    ]);
  });

  it("uma unidade por linha funciona sem ###", () => {
    const r = parseFormattedText([ok("A"), ok("B")].join("\n"), BM);
    // Duas linhas sem ### = uma unidade só de duas linhas → ambíguo, bloqueia.
    expect(r.units).toEqual([]);
    expect(r.invalid[0]!.reason).toContain("uma linha por unidade");
  });

  it("preserva hífens internos (sem espaços) em IDs, nomes e URLs", () => {
    const raw = ok("BM-250-A", "Conta-Norte");
    const r = parseFormattedText(raw, BM);
    expect(r.invalid).toEqual([]);
    expect(r.units[0]!.cells[0]).toBe("BM-250-A");
    expect(r.units[0]!.cells[1]).toBe("Conta-Norte");
  });

  it("hífen com espaços dentro de um valor é ambíguo e bloqueia", () => {
    const r = parseFormattedText(ok("BM-250-A", "Conta - Norte"), BM);
    expect(r.units).toEqual([]);
    expect(r.invalid[0]!.reason).toContain("dentro de algum valor");
  });

  it("bloqueia separador dentro de um valor (ambíguo), sem importar parcialmente", () => {
    const r = parseFormattedText(
      `ID1 - Nome - https://example.com/a - https://example.com/b - extra`,
      BM,
    );
    expect(r.units).toEqual([]);
    expect(r.invalid[0]!.reason).toContain("dentro de algum valor");
  });

  it("bloqueia campos faltantes sem deslocar os seguintes", () => {
    const r = parseFormattedText(`ID1 - Nome - https://example.com/a`, BM);
    expect(r.units).toEqual([]);
    expect(r.invalid[0]!.reason).toContain("faltam campos");
  });

  it("bloqueia bloco vazio entre separadores", () => {
    const r = parseFormattedText([ok("A"), "###", "###", ok("B")].join("\n"), BM);
    expect(r.invalid.some((e) => e.reason.includes("Bloco vazio"))).toBe(true);
  });

  it("bloqueia link inválido identificando unidade e campo", () => {
    const r = parseFormattedText(`ID1 - Nome - não-é-link - https://example.com/b`, BM);
    expect(r.units).toEqual([]);
    expect(r.invalid[0]!.reason).toContain('Unidade 1: o campo "Link 1"');
  });

  it("bloqueia ID repetido no lote", () => {
    const r = parseFormattedText([ok("DUP"), "###", ok("DUP")].join("\n"), BM);
    expect(r.invalid.some((e) => e.reason.includes('Unidade 2: ID da BM "DUP" repetido'))).toBe(
      true,
    );
  });
});

describe("parseFormattedText — padrão linha em branco (todos os produtos)", () => {
  const GOOGLE: ImportFormat = {
    separator: "|",
    unitSeparator: "",
    fields: [
      { label: "GMAIL", required: true },
      { label: "SENHA", required: true },
      { label: "COD2FA", required: true },
      { label: "ID GOOGLE", required: true },
    ],
  };
  const g = (n: number) =>
    `google0${n}@example.com|SenhaFake0${n}!|2FAFICTICIO0${n}|GOOGLETESTE00${n}`;

  it("linha em branco separa unidades sem ### (BM)", () => {
    const r = parseFormattedText([ok("ID001", "A"), "", ok("ID002", "B")].join("\n"), BM);
    expect(r.invalid).toEqual([]);
    expect(r.units.map((u) => u.cells[0])).toEqual(["ID001", "ID002"]);
  });

  it("funciona para formato sem separador de unidades (Google Ads com |)", () => {
    const r = parseFormattedText([g(1), "", g(2)].join("\n"), GOOGLE);
    expect(r.invalid).toEqual([]);
    expect(r.units).toHaveLength(2);
    expect(r.units[0]!.cells).toEqual([
      "google01@example.com",
      "SenhaFake01!",
      "2FAFICTICIO01",
      "GOOGLETESTE001",
    ]);
  });

  it("várias linhas em branco seguidas valem como uma separação; brancos no início/fim não geram unidades", () => {
    const r = parseFormattedText(["", "  ", ok("A"), "", "", "\t", ok("B"), "", ""].join("\n"), BM);
    expect(r.invalid).toEqual([]);
    expect(r.units.map((u) => u.cells[0])).toEqual(["A", "B"]);
  });

  it("aceita quebras de linha Windows (CRLF)", () => {
    const r = parseFormattedText(`${ok("A")}\r\n\r\n${ok("B")}\r\n`, BM);
    expect(r.invalid).toEqual([]);
    expect(r.units).toHaveLength(2);
  });

  it("quebra de linha simples NÃO separa unidades: unidade de duas linhas é ambígua e bloqueia", () => {
    const r = parseFormattedText([g(1), g(2)].join("\n"), GOOGLE);
    expect(r.units).toEqual([]);
    expect(r.invalid[0]!.reason).toContain("uma linha por unidade");
  });

  it("separador legado ### continua aceito e pode coexistir com linhas em branco", () => {
    const r = parseFormattedText([ok("A"), "###", ok("B"), "", ok("C")].join("\n"), BM);
    expect(r.invalid).toEqual([]);
    expect(r.units.map((u) => u.cells[0])).toEqual(["A", "B", "C"]);
  });
});

describe("validateGridRows (grade)", () => {
  it("monta o valor canônico na ordem do formato, preservando células vazias não obrigatórias", () => {
    const fmt: ImportFormat = {
      separator: " - ",
      unitSeparator: "###",
      fields: [{ label: "ID" }, { label: "Nome" }, { label: "Extra", required: false }],
    };
    const r = validateGridRows([["X1", "Nome X", ""]], fmt);
    expect(r.invalid).toEqual([]);
    expect(r.units[0]!.value).toBe("X1 - Nome X - ");
  });

  it("ignora linhas totalmente vazias sem deslocar posições", () => {
    const r = validateGridRows(
      [
        ["", "", "", ""],
        ["A", "N", "https://a.co/1", "https://a.co/2"],
      ],
      BM,
    );
    expect(r.invalid).toEqual([]);
    expect(r.units).toHaveLength(1);
  });

  it("bloqueia célula que contém o separador (ambíguo)", () => {
    const r = validateGridRows([["A", "Nome - composto", "https://a.co/1", "https://a.co/2"]], BM);
    expect(r.units).toEqual([]);
    expect(r.invalid[0]!.reason).toContain('o campo "Nome da BM" contém o separador');
  });

  it("bloqueia campo obrigatório vazio identificando unidade e campo", () => {
    const r = validateGridRows([["", "N", "https://a.co/1", "https://a.co/2"]], BM);
    expect(r.invalid[0]!.reason).toContain('Unidade 1: o campo "ID da BM" é obrigatório');
  });

  it("bloqueia quantidade de colunas diferente do formato", () => {
    const r = validateGridRows([["A", "N", "https://a.co/1"]], BM);
    expect(r.invalid[0]!.reason).toContain("faltam campos");
  });
});

describe("validateCells / duplicateIdErrors / isValidHttpUrl", () => {
  it("validateCells retorna vazio para unidade válida", () => {
    expect(validateCells(["A", "N", "https://a.co/1", "https://a.co/2"], BM, 1)).toEqual([]);
  });
  it("duplicateIdErrors ignora IDs vazios (já tratados como obrigatórios)", () => {
    expect(duplicateIdErrors([{ cells: ["", "x"] }, { cells: ["", "y"] }], BM)).toEqual([]);
  });
  it("links: só http/https completos", () => {
    expect(isValidHttpUrl("https://business.facebook.com/abc?x=1")).toBe(true);
    expect(isValidHttpUrl("http://a.co")).toBe(true);
    expect(isValidHttpUrl("ftp://a.co")).toBe(false);
    expect(isValidHttpUrl("a.co/abc")).toBe(false);
    expect(isValidHttpUrl("javascript:alert(1)")).toBe(false);
  });
});

describe("unitFields: formato explícito tem prioridade sobre 'Rótulo: valor'", () => {
  it("linha com URLs usa o formato confirmado, não o ':' da URL", async () => {
    const { unitFields } = await import("@/lib/customer-units");
    const fmt = {
      separator: " - ",
      confirmed: true,
      unitSeparator: "###",
      unitType: "BM",
      version: 1,
      fields: [
        { label: "ID da BM", protected: false },
        { label: "Nome da BM", protected: false },
        { label: "Link 1", protected: true, kind: "link" as const },
        { label: "Link 2", protected: true, kind: "link" as const },
      ],
    };
    const raw = "QABM-001 - BM Fictícia Alfa - https://example.com/a/1 - https://example.com/a/2";
    const f = unitFields(raw, fmt);
    expect(f?.map((x) => x.label)).toEqual(["ID da BM", "Nome da BM", "Link 1", "Link 2"]);
    expect(f?.[2]?.value).toBe("https://example.com/a/1");
    expect(f?.[2]?.secret).toBe(true);
    expect(f?.[0]?.secret).toBe(false);
  });
});

describe("normalizeSpreadsheetText: colagem de planilha com tabulação", () => {
  const fmt = {
    separator: " - ",
    unitSeparator: "",
    fields: [
      { label: "ID da BM", required: true, kind: "text" as const },
      { label: "Nome da BM", required: true, kind: "text" as const },
      { label: "Link 1", required: true, kind: "link" as const },
      { label: "Link 2", required: true, kind: "link" as const },
    ],
  };
  it("converte linhas tabuladas para o separador confirmado e preserva células vazias", () => {
    const raw =
      "ID1\tBM Alfa\thttps://ex.com/a/1\thttps://ex.com/a/2\n\nID2\tBM Beta\thttps://ex.com/b/1\t";
    const r = normalizeSpreadsheetText(raw, fmt);
    expect(r.headerError).toBeNull();
    expect(r.text).toBe(
      "ID1 - BM Alfa - https://ex.com/a/1 - https://ex.com/a/2\n\nID2 - BM Beta - https://ex.com/b/1 - ",
    );
  });
  it("aponta o cabeçalho da planilha como erro claro", () => {
    const raw = "id\tnome\tlink1\tlink2\nID1\tBM Alfa\thttps://ex.com/a/1\thttps://ex.com/a/2";
    const r = normalizeSpreadsheetText(raw, fmt);
    expect(r.headerError?.reason).toContain("cabeçalho");
  });
  it("mantém linha sem tabulação e linha com número errado de células intactas", () => {
    const raw = "só-uma-coluna\tcom-duas\nID1 - BM Alfa - https://ex.com/a/1 - https://ex.com/a/2";
    const r = normalizeSpreadsheetText(raw, fmt);
    expect(r.headerError).toBeNull();
    expect(r.text).toBe(raw);
  });
  it("lote tabulado convertido passa no parseFormattedText e valida links", () => {
    const raw = normalizeSpreadsheetText(
      "ID1\tBM Alfa\thttps://ex.com/a/1\thttps://ex.com/a/2",
      fmt,
    ).text;
    const parsed = parseFormattedText(raw, fmt);
    expect(parsed.units).toHaveLength(1);
    expect(parsed.invalid).toHaveLength(0);
    expect(parsed.units[0]?.cells[2]).toBe("https://ex.com/a/1");
  });

  it("numera o ID repetido pela linha da grade mesmo com uma linha recusada antes", () => {
    const f = {
      separator: " - ",
      unitSeparator: "",
      fields: [
        { label: "ID", required: true },
        { label: "Link", required: true, kind: "link" as const },
      ],
    };
    const r = validateGridRows(
      [
        ["A1", "https://example.com/1"],
        ["A2", "nao-e-link"],
        ["A1", "https://example.com/3"],
      ],
      f,
    );
    expect(
      r.invalid.some((e) =>
        e.reason.includes('Unidade 3: ID "A1" repetido (já está na unidade 1)'),
      ),
    ).toBe(true);
    expect(
      r.invalid.some((e) => e.reason.startsWith("Unidade 2:") && e.reason.includes("link")),
    ).toBe(true);
  });
});
