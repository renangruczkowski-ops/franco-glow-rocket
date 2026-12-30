import { describe, expect, it } from "vitest";
import { blockFields, splitInventoryUnits } from "./inventory-blocks";
import { parseDelivery } from "./delivery-fields";

const ok =
  "Produto: X\nE-mail: a@example.com\nSenha:  Esp aço#1 \nChave de configuração do 2FA: ABC\nID Google: 1";
describe("splitInventoryUnits", () => {
  it("formato antigo: uma linha = uma unidade", () => {
    expect(splitInventoryUnits("a|b\n\n c|d \n")).toEqual({
      format: "lines",
      units: ["a|b", "c|d"],
      invalid: [],
    });
  });
  it("blocos: linhas vazias não criam itens e valores são preservados", () => {
    const r = splitInventoryUnits(`\n${ok}\n\n\n${ok.replace("a@", "b@")}\n`);
    expect(r.units).toHaveLength(2);
    expect(r.invalid).toEqual([]);
    expect(blockFields(r.units[0]!)?.find((f) => f.label === "Senha")?.value).toBe(" Esp aço#1 ");
  });
  it("sinaliza incompletos, ambíguos e conteúdo solto", () => {
    const r = splitInventoryUnits(`solto\nProduto: X\nE-mail: a\nE-mail: b\nCampo novo: 1`);
    const reasons = r.invalid.map((i) => i.reason).join(" ");
    expect(reasons).toMatch(/antes do primeiro/);
    expect(reasons).toMatch(/repetido/);
    expect(reasons).toMatch(/sem identificação/);
    expect(reasons).toMatch(/Falta o campo "Senha"/);
  });
  it("exibição: dois blocos entregues viram dois itens rotulados, 2FA ≠ código temporário", () => {
    const u = parseDelivery(`${ok}\n\n${ok}`, null);
    expect(u).toHaveLength(2);
    expect(u[0]!.fields.map((f) => [f.label, f.kind])).toContainEqual([
      "Chave de configuração do 2FA",
      "totp_seed",
    ]);
    expect(u[0]!.fields.some((f) => f.label === "Produto")).toBe(false);
  });
});

describe("lote com nome de produto repetido", () => {
  it("14 blocos com o mesmo Produto viram 14 itens e e-mails distintos", async () => {
    const { blockEmail } = await import("./inventory-blocks");
    const raw = Array.from(
      { length: 14 },
      (_, i) =>
        `Produto: GMAIL DE 1 A 2 ANOS\nE-mail: ficticio${i}@example.com\nSenha: S#${i}\nChave de configuração do 2FA: aaaa bbbb ${i}\nID Google: 000-${i}`,
    ).join("\n\n");
    const r = splitInventoryUnits(raw);
    expect(r.units).toHaveLength(14);
    expect(r.invalid).toEqual([]);
    expect(new Set(r.units.map(blockEmail)).size).toBe(14);
    expect(blockEmail("Produto: X\nE-mail:  A@Example.com \nSenha: x")).toBe("a@example.com");
  });
});
