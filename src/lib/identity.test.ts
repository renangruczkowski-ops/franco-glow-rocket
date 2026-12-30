import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertPurchaseIdentity, computeIdentityState } from "./identity.server";
const mocks = vi.hoisted(() => ({ getUserById: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { auth: { admin: { getUserById: mocks.getUserById } }, from: mocks.from },
}));

// Documentos fictícios gerados apenas para teste (não pertencem a pessoas reais).
const CPF = "52998224725";
const CNPJ = "11222333000181";
const pj = {
  person_type: "pj",
  company_name: "Empresa Teste",
  cnpj: CNPJ,
  rep_name: "Fulano Teste",
  rep_cpf: CPF,
  rep_declared_at: "2026-01-01",
  confirmed_at: "2026-01-01",
};

describe("dados do responsável", () => {
  it("pessoa física com CPF válido fica validada", () =>
    expect(computeIdentityState(CPF, null).status).toBe("data_validated"));
  it("conta antiga sem CPF fica pendente", () =>
    expect(computeIdentityState(null, null).status).toBe("pending"));
  it("CPF inválido fica pendente", () =>
    expect(computeIdentityState("11111111111", null).status).toBe("pending"));
  it("empresa sem CPF do representante fica pendente", () =>
    expect(computeIdentityState(null, { ...pj, rep_cpf: null }).missing).toContain("rep_cpf"));
  it("empresa sem declaração fica pendente", () =>
    expect(computeIdentityState(null, { ...pj, rep_declared_at: null }).status).toBe("pending"));
  it("empresa completa fica validada e mascarada", () => {
    const s = computeIdentityState(null, pj);
    expect(s.status).toBe("data_validated");
    expect(s.repCpfMasked).not.toContain(CPF);
  });
});

describe("purchase contact verification", () => {
  const confirmedAt = "2026-01-01T00:00:00Z";
  beforeEach(() => {
    mocks.getUserById.mockReset();
    mocks.from.mockReset();
    mocks.from.mockImplementation((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === "profiles" ? { cpf: CPF } : null,
          }),
        }),
      }),
    }));
    vi.stubEnv("FRANCO_REQUIRE_VERIFIED_PHONE", "true");
  });
  afterEach(() => vi.unstubAllEnvs());
  it("rejects missing phone confirmation even when CPF is valid", async () => {
    mocks.getUserById.mockResolvedValue({
      data: { user: { phone: "5511999999999", email_confirmed_at: confirmedAt } },
      error: null,
    });
    await expect(assertPurchaseIdentity("synthetic-user")).rejects.toThrow("IDENTITY_REQUIRED");
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("rejects missing email confirmation", async () => {
    mocks.getUserById.mockResolvedValue({
      data: { user: { phone: "5511999999999", phone_confirmed_at: confirmedAt } },
      error: null,
    });
    await expect(assertPurchaseIdentity("synthetic-user")).rejects.toThrow("IDENTITY_REQUIRED");
  });
  it("rejects provider errors rather than bypassing the gate", async () => {
    mocks.getUserById.mockResolvedValue({ data: { user: null }, error: new Error("test") });
    await expect(assertPurchaseIdentity("synthetic-user")).rejects.toThrow("IDENTITY_REQUIRED");
  });
  it("allows confirmed contacts and valid CPF", async () => {
    mocks.getUserById.mockResolvedValue({
      data: {
        user: {
          phone: "5511999999999",
          phone_confirmed_at: confirmedAt,
          email_confirmed_at: confirmedAt,
        },
      },
      error: null,
    });
    await expect(assertPurchaseIdentity("synthetic-user")).resolves.toBeUndefined();
  });
  it("preserves CPF gate while phone feature remains disabled", async () => {
    vi.stubEnv("FRANCO_REQUIRE_VERIFIED_PHONE", "false");
    mocks.from.mockImplementation(() => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
    }));
    await expect(assertPurchaseIdentity("synthetic-user")).rejects.toThrow("IDENTITY_REQUIRED");
    expect(mocks.getUserById).not.toHaveBeenCalled();
  });
});
