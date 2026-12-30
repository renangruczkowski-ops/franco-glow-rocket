import { describe, expect, it } from "vitest";
import { translateAuthError } from "./auth-errors";

describe("translateAuthError", () => {
  it("login inválido não revela se o e-mail existe", () => {
    expect(translateAuthError(new Error("Invalid login credentials"), "login")).toBe(
      "E-mail ou senha inválidos.",
    );
  });
  it("cadastro duplicado usa mensagem neutra", () => {
    const msg = translateAuthError(
      { message: "User already registered", code: "user_already_exists" },
      "signup",
    );
    expect(msg).not.toMatch(/já existe|already/i);
    expect(msg).toContain("recupere");
  });
  it("mantém validações já em português", () => {
    expect(translateAuthError(new Error("Informe um CPF válido."), "signup")).toBe(
      "Informe um CPF válido.",
    );
  });
  it("erro desconhecido em inglês vira genérico", () => {
    expect(translateAuthError(new Error("Something weird"), "reset")).toMatch(/Não foi possível/);
  });
  it("limite de tentativas", () => {
    expect(translateAuthError(new Error("email rate limit exceeded"), "reset")).toMatch(
      /Muitas tentativas/,
    );
  });
});
