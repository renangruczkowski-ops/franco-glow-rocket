import { describe, expect, it } from "vitest";
import { computeIdentityState } from "./identity.server";

// Documentos fictícios gerados apenas para teste (não pertencem a pessoas reais).
const CPF = "52998224725";
const CNPJ = "11222333000181";
const pj = { person_type: "pj", company_name: "Empresa Teste", cnpj: CNPJ, rep_name: "Fulano Teste", rep_cpf: CPF, rep_declared_at: "2026-01-01", confirmed_at: "2026-01-01" };

describe("dados do responsável", () => {
  it("pessoa física com CPF válido fica validada", () => expect(computeIdentityState(CPF, null).status).toBe("data_validated"));
  it("conta antiga sem CPF fica pendente", () => expect(computeIdentityState(null, null).status).toBe("pending"));
  it("CPF inválido fica pendente", () => expect(computeIdentityState("11111111111", null).status).toBe("pending"));
  it("empresa sem CPF do representante fica pendente", () => expect(computeIdentityState(null, { ...pj, rep_cpf: null }).missing).toContain("rep_cpf"));
  it("empresa sem declaração fica pendente", () => expect(computeIdentityState(null, { ...pj, rep_declared_at: null }).status).toBe("pending"));
  it("empresa completa fica validada e mascarada", () => {
    const s = computeIdentityState(null, pj);
    expect(s.status).toBe("data_validated");
    expect(s.repCpfMasked).not.toContain(CPF);
  });
});
