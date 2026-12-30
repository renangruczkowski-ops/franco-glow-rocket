import { describe, expect, it } from "vitest";
import { unwrapList, unwrapMaybe } from "@/lib/admin-read";
import { isAccessDenied } from "@/lib/query-errors";

describe("unwrapList", () => {
  it("falha de consulta vira erro explícito, nunca lista vazia", () => {
    expect(() =>
      unwrapList({ data: null, error: { message: "permission denied" } }, "a fila de entregas"),
    ).toThrow("Não foi possível carregar a fila de entregas.");
  });

  it("consulta sem linhas retorna lista vazia legítima", () => {
    expect(unwrapList({ data: null, error: null }, "a fila de entregas")).toEqual([]);
    expect(unwrapList({ data: [], error: null }, "a fila de entregas")).toEqual([]);
  });

  it("consulta com linhas retorna as linhas", () => {
    expect(unwrapList({ data: [{ id: 1 }], error: null }, "a fila de entregas")).toEqual([
      { id: 1 },
    ]);
  });
});

describe("unwrapMaybe", () => {
  it("falha de consulta vira erro explícito, nunca 'não encontrado'", () => {
    expect(() =>
      unwrapMaybe({ data: null, error: { message: "connection lost" } }, "a ficha do cliente"),
    ).toThrow("Não foi possível carregar a ficha do cliente.");
  });

  it("consulta sem resultado retorna null (inexistente de verdade)", () => {
    expect(unwrapMaybe({ data: null, error: null }, "a ficha do cliente")).toBeNull();
  });
});

describe("isAccessDenied: erro de permissão ≠ acesso negado", () => {
  it("reconhece as negações reais do servidor", () => {
    expect(isAccessDenied(new Error("Acesso restrito."))).toBe(true);
    expect(isAccessDenied(new Error("Você não tem permissão para esta ação."))).toBe(true);
    expect(
      isAccessDenied(new Error("Verificação em duas etapas obrigatória para esta ação.")),
    ).toBe(true);
  });

  it("falha ao validar permissões NÃO é acesso negado (merece nova tentativa)", () => {
    expect(isAccessDenied(new Error("Não foi possível validar o acesso administrativo."))).toBe(
      false,
    );
    expect(
      isAccessDenied(new Error("Não foi possível carregar as permissões administrativas.")),
    ).toBe(false);
  });

  it("falha de leitura NÃO é acesso negado", () => {
    expect(isAccessDenied(new Error("Não foi possível carregar a fila de entregas."))).toBe(false);
    expect(isAccessDenied(new Error("Não foi possível carregar a ficha do cliente."))).toBe(false);
  });

  it("erro desconhecido nunca é tratado como acesso negado", () => {
    expect(isAccessDenied(new Error("fetch failed"))).toBe(false);
    expect(isAccessDenied(undefined)).toBe(false);
    expect(isAccessDenied("Cliente não encontrado.")).toBe(false);
  });
});
