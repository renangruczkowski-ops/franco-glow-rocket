import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ read: vi.fn(), auth: { authenticated: true } }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = { middleware: () => chain, handler: (handler: unknown) => handler };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: mocks.auth }));
vi.mock("@/lib/admin-security", () => ({ ADMIN_MFA_REQUIRED: false }));
vi.mock("./clonezin.server", () => ({ readClonezinProduct: mocks.read }));
import { getClonezinProduct } from "./clonezin.functions";

type TestContext = {
  userId: string;
  claims: Record<string, unknown>;
  supabase: { from: ReturnType<typeof vi.fn> };
};
const invoke = getClonezinProduct as unknown as (input: {
  context: TestContext;
}) => Promise<unknown>;

function context(roles: string[], permissions: string[] = [], roleError: unknown = null) {
  const from = vi.fn((table: string) => ({
    select: () => ({
      eq: async () => ({ data: roles.map((role) => ({ role })), error: roleError }),
      in: async () => ({
        data: table === "role_permissions" ? permissions.map((permission) => ({ permission })) : [],
        error: null,
      }),
    }),
  }));
  return { userId: "simulated-owner", claims: {}, supabase: { from } };
}

describe("Clonezin — autorização antes da consulta", () => {
  beforeEach(() => {
    mocks.read.mockReset();
    mocks.read.mockResolvedValue({ externalId: 49250, available: 1, priceCents: 250 });
  });
  it("recusa cliente conectado sem chamar o fornecedor", async () => {
    await expect(invoke({ context: context([]) })).rejects.toThrow("Acesso restrito");
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("recusa papel sem catalog:write", async () => {
    await expect(invoke({ context: context(["support_agent"], ["support:read"]) })).rejects.toThrow(
      "permissão",
    );
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("falha fechada quando a validação de papéis falha", async () => {
    await expect(
      invoke({ context: context(["super_admin"], [], { message: "simulated failure" }) }),
    ).rejects.toThrow("validar");
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("permite catalog:write validado no servidor", async () => {
    await expect(
      invoke({ context: context(["catalog_manager"], ["catalog:write"]) }),
    ).resolves.toMatchObject({ externalId: 49250 });
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });
});
