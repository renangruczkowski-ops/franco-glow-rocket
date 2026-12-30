import { describe, expect, it } from "vitest";
import { unitFields, parseFormat } from "./customer-units";

const fmt = {
  separator: "|",
  confirmed: true,
  fields: [
    { label: "Código", protected: false },
    { label: "E-mail", protected: false },
    { label: "Senha", protected: true },
  ],
};

describe("unitFields", () => {
  const google223 =
    "Produto: Conta Google fictícia\nE-mail: conta@example.invalid\nSenha: SENHA_FICTICIA\nChave de configuração do 2FA: CHAVE_FICTICIA\nID Google: ID_FICTICIO";
  it("#223 preserva as cinco linhas nomeadas na ordem original sem formato posicional", () => {
    expect(unitFields(google223)?.map((field) => [field.label, field.value])).toEqual([
      ["Produto", "Conta Google fictícia"],
      ["E-mail", "conta@example.invalid"],
      ["Senha", "SENHA_FICTICIA"],
      ["Chave de configuração do 2FA", "CHAVE_FICTICIA"],
      ["ID Google", "ID_FICTICIO"],
    ]);
  });
  it("#223 mantém senha e chave de configuração do 2FA protegidas", () => {
    expect(
      unitFields(google223)
        ?.filter((field) => field.secret)
        .map((field) => field.label),
    ).toEqual(["Senha", "Chave de configuração do 2FA"]);
  });
  it.each(["http", "https", "ftp"])(
    "não confunde URL %s após traços com rótulo sem formato confirmado",
    (scheme) => {
      const raw = `  FICTICIO-228 - exemplo - ${scheme}://example.invalid/acesso?q=1 - final  `;
      expect(unitFields(raw)).toBeNull();
      expect(unitFields(raw, { ...fmt, confirmed: false })).toBeNull();
    },
  );
  it("preserva rótulos reais com hífen e URL no valor", () => {
    expect(
      unitFields(
        "E-mail: ficticio@example.invalid\nLink de acesso: https://example.invalid/acesso",
      ),
    ).toEqual([
      { label: "E-mail", value: "ficticio@example.invalid", secret: false },
      { label: "Link de acesso", value: "https://example.invalid/acesso", secret: true },
    ]);
  });
  it("mantém o formato confirmado com traços e URLs", () => {
    const raw = "FICTICIO-233 - exemplo - https://example.invalid/acesso";
    expect(unitFields(raw, { ...fmt, separator: " - " })).toEqual([
      { label: "Código", value: "FICTICIO-233", secret: false },
      { label: "E-mail", value: "exemplo", secret: false },
      { label: "Senha", value: "https://example.invalid/acesso", secret: true },
    ]);
  });
  it("rótulos reais; desconhecidos ficam protegidos", () => {
    const f = unitFields("ID: 1\nE-mail: a@b.c\nObservação: x\nToken: t")!;
    expect(f.map((x) => [x.label, x.secret])).toEqual([
      ["ID", false],
      ["E-mail", false],
      ["Observação", true],
      ["Token", true],
    ]);
  });
  it("linha só com formato confirmado e partes exatas", () => {
    expect(unitFields("C1|a@b.c|p w|", fmt)).toBeNull();
    expect(unitFields("C1|a@b.c|p w", { ...fmt, confirmed: false })).toBeNull();
    expect(unitFields("C1|a@b.c|p w")).toBeNull();
    expect(unitFields("C1|a@b.c|p w", fmt)).toEqual([
      { label: "Código", value: "C1", secret: false },
      { label: "E-mail", value: "a@b.c", secret: false },
      { label: "Senha", value: "p w", secret: true },
    ]);
  });
  it("formato sem marcação explícita fica protegido", () => {
    expect(
      parseFormat({ separator: "|", confirmed: true, fields: [{ label: "X" }] })!.fields[0]!
        .protected,
    ).toBe(true);
  });
});
