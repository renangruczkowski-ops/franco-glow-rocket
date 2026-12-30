import { describe, expect, it } from "vitest";
import { isAccessDenied } from "./query-errors";

describe("isAccessDenied", () => {
  it("reconhece permissão ausente", () =>
    expect(isAccessDenied(new Error("Você não tem permissão para esta ação."))).toBe(true));
  it("reconhece conta sem papel administrativo", () =>
    expect(isAccessDenied(new Error("Acesso restrito."))).toBe(true));
  it("falha de consulta não é acesso negado", () =>
    expect(isAccessDenied(new Error("Não foi possível carregar os dados financeiros."))).toBe(
      false,
    ));
  it("erro de rede não é acesso negado", () =>
    expect(isAccessDenied(new TypeError("Failed to fetch"))).toBe(false));
  it("restrição de fornecedor a Super Admin é acesso negado", () =>
    expect(isAccessDenied(new Error("Somente Super Admin."))).toBe(true));
  it("restrição da conexão Notion a Super Admin é acesso negado", () =>
    expect(
      isAccessDenied(new Error("Apenas Super Admin pode configurar o webhook do Notion.")),
    ).toBe(true));
  it("falha ao verificar papel nunca equivale a falta de permissão", () =>
    expect(
      isAccessDenied(new Error("Não foi possível verificar sua permissão. Tente novamente.")),
    ).toBe(false));
});
