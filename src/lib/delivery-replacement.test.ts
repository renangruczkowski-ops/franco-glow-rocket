import { describe, expect, it } from "vitest";
import { replacementPresentation, unitIdentity } from "./delivery-replacement";
const payload = {
  value: "new1\n\nnew2",
  units: [{ value: "new1" }, { value: "new2" }],
  replacement: {
    version: 1,
    expired: [
      {
        id: "118156707132141",
        name: "Mineracao Usiminas",
        original: "https://example.com/?token=old1",
      },
      {
        id: "1645714906970386",
        name: "Agrex do Brasil Ltda.",
        original: "https://example.com/?token=old2",
      },
    ],
  },
};
describe("two BM replacements", () => {
  it("keeps exactly two expired records with no old invitation tokens", () => {
    const r = replacementPresentation(payload, 2);
    expect(r?.expired.map((e) => e.value)).toEqual([
      "link expirado / resolvido",
      "link expirado / resolvido",
    ]);
    expect(JSON.stringify(r)).not.toContain("token=old");
  });
  it("exposes exactly two replacement units without counting four purchased units", () => {
    expect(replacementPresentation(payload, 2)?.units).toEqual([
      {
        index: 0,
        value: "new1",
        status: "replacement",
        replaces: { id: "118156707132141", name: "Mineracao Usiminas" },
      },
      {
        index: 1,
        value: "new2",
        status: "replacement",
        replaces: { id: "1645714906970386", name: "Agrex do Brasil Ltda." },
      },
    ]);
    expect(replacementPresentation(payload, 4)).toBeNull();
  });
});
describe("troca parcial por erro (2 de 4 BMS)", () => {
  const partial = {
    value: "a\n\nb\n\nc\n\nd",
    units: [{ value: "a" }, { value: "b" }, { value: "c" }, { value: "d" }],
    replacement: {
      version: 1,
      recorded_at: "2026-11-18T11:18:35.24653+00:00",
      replaced_units: [0, 3],
      expired: [
        { id: "228525141591670", name: "Sonangol", reason: "error" },
        { id: "168687177965508", name: "Comexport", reason: "error" },
      ],
    },
  };
  it("marca as 2 antigas como erro", () => {
    const r = replacementPresentation(partial, 4);
    expect(r?.expired.map((e) => e.label)).toEqual(["Erro · resolvido", "Erro · resolvido"]);
  });
  it("só as posições trocadas viram reposição; as outras 2 continuam entregues", () => {
    expect(replacementPresentation(partial, 4)?.units.map((u) => u.status)).toEqual([
      "replacement",
      "original",
      "original",
      "replacement",
    ]);
  });
  it("recusa posição repetida ou fora do pedido", () => {
    expect(
      replacementPresentation(
        { ...partial, replacement: { ...partial.replacement, replaced_units: [0, 0] } },
        4,
      ),
    ).toBeNull();
    expect(
      replacementPresentation(
        { ...partial, replacement: { ...partial.replacement, replaced_units: [0, 4] } },
        4,
      ),
    ).toBeNull();
  });
  it("guarda a data da troca (18/11) e qual BM nova substitui qual", () => {
    const r = replacementPresentation(partial, 4);
    expect(r?.replacedAt).toBe("2026-11-18T11:18:35.246Z");
    expect(r?.units[0]?.replaces?.name).toBe("Sonangol");
    expect(r?.units[3]?.replaces?.name).toBe("Comexport");
    expect(r?.units[1]?.replaces).toBeNull();
  });
});
describe("troca das 4 BMS do pedido #159 (uma com ID truncado pela planilha)", () => {
  const full = {
    value: "a\n\nb\n\nc\n\nd",
    units: [{ value: "a" }, { value: "b" }, { value: "c" }, { value: "d" }],
    replacement: {
      version: 1,
      expired: [
        { id: "1604224754434992", name: "x" },
        { id: "1,00943E+15", name: "y" },
        { id: "2119151696144691", name: "z" },
        { id: "1800489694524472", name: "w" },
      ],
    },
  };
  it("aceita o ID truncado e marca as 4 como link expirado", () => {
    expect(replacementPresentation(full, 4)?.expired.map((e) => e.id)).toEqual([
      "1604224754434992",
      "1,00943E+15",
      "2119151696144691",
      "1800489694524472",
    ]);
  });
  it("continua recusando ID que não é de BM", () => {
    expect(
      replacementPresentation(
        {
          ...full,
          replacement: {
            ...full.replacement,
            expired: [{ id: "abc", name: "x" }, ...full.replacement.expired.slice(1)],
          },
        },
        4,
      ),
    ).toBeNull();
  });
});
describe("identidade pública da BM", () => {
  it("mostra só ID e nome, nunca o link", () => {
    expect(
      unitIdentity(
        "1601245815118473\tArauco Ms\thttps://business.facebook.com/invitation/?token=x",
      ),
    ).toEqual({ id: "1601245815118473", name: "Arauco Ms" });
    expect(unitIdentity("1133269589643175\tTroca / Reposição\thttps://x")).toEqual({
      id: "1133269589643175",
      name: null,
    });
  });
});
