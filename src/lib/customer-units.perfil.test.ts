import { describe, expect, it } from "vitest";
import { parseFormat, unitFields } from "./customer-units";

/** Formato Perfil v2 confirmado pelo dono (23/out): 11 posições, só ID e E-mail visíveis. */
const perfilV2 = parseFormat({
  separator: "|",
  confirmed: true,
  unit_type: "Perfil",
  unit_separator: null,
  version: 2,
  fields: [
    { label: "ID", protected: false },
    { label: "E-mail", protected: false },
    { label: "Senha do e-mail", protected: true },
    { label: "Senha do perfil", protected: true },
    { label: "Código 2FA", protected: true },
    { label: "Cookies", protected: true },
    { label: "Acesso ao e-mail", protected: true },
    { label: "ESTILO PERFIL", protected: true },
    { label: "N PAG", protected: true },
    { label: "E BM", protected: true },
    { label: "SETADOS", protected: true },
  ],
});

// Linha fictícia com a mesma forma das unidades reais (11 partes, "|" como separador).
const LINHA = [
  "123456789012345",
  "cliente@teste.com",
  "SenhaFicticia!",
  "PerfilFicticio123",
  "CODIGO2FA-FICTICIO",
  '[{"name":"c_user","value":"123"}]',
  "https://acesso-ficticio.example/",
  "PERFIL NORMAL",
  "0",
  "0",
  "setados",
].join(" | ");

describe("Formato Perfil v2 (11 colunas)", () => {
  it("separa a linha nas 11 colunas confirmadas, na ordem do dono", () => {
    const fields = unitFields(LINHA, perfilV2);
    expect(fields?.map((f) => f.label)).toEqual([
      "ID",
      "E-mail",
      "Senha do e-mail",
      "Senha do perfil",
      "Código 2FA",
      "Cookies",
      "Acesso ao e-mail",
      "ESTILO PERFIL",
      "N PAG",
      "E BM",
      "SETADOS",
    ]);
  });

  it("mostra só ID e E-mail sem revelar; todo o resto fica protegido", () => {
    const fields = unitFields(LINHA, perfilV2);
    expect(fields?.find((f) => f.label === "ID")).toMatchObject({
      secret: false,
      value: "123456789012345",
    });
    expect(fields?.find((f) => f.label === "E-mail")).toMatchObject({
      secret: false,
      value: "cliente@teste.com",
    });
    for (const label of [
      "Senha do e-mail",
      "Senha do perfil",
      "Código 2FA",
      "Cookies",
      "Acesso ao e-mail",
      "ESTILO PERFIL",
      "N PAG",
      "E BM",
      "SETADOS",
    ]) {
      expect(fields?.find((f) => f.label === label)?.secret).toBe(true);
    }
  });

  it("cada coluna recebe exatamente a sua posição", () => {
    const fields = unitFields(LINHA, perfilV2);
    expect(fields?.find((f) => f.label === "ESTILO PERFIL")?.value).toBe("PERFIL NORMAL");
    expect(fields?.find((f) => f.label === "N PAG")?.value).toBe("0");
    expect(fields?.find((f) => f.label === "E BM")?.value).toBe("0");
    expect(fields?.find((f) => f.label === "SETADOS")?.value).toBe("setados");
  });

  it("linha com quantidade errada de posições NÃO é adivinhada (cai no conteúdo original)", () => {
    const curta = LINHA.split(" | ").slice(0, 7).join(" | ");
    expect(unitFields(curta, perfilV2)).toBeNull();
  });

  it("o formato v1 de 7 campos não separa a linha de 11 posições (comportamento antigo mantido seguro)", () => {
    const v1 =
      perfilV2 &&
      parseFormat({
        separator: perfilV2.separator,
        confirmed: true,
        unit_type: perfilV2.unitType ?? null,
        unit_separator: perfilV2.unitSeparator ?? null,
        version: perfilV2.version ?? null,
        fields: perfilV2.fields.slice(0, 7),
      });
    expect(unitFields(LINHA, v1)).toBeNull();
  });
});
