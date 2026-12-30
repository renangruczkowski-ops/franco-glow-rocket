import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  header: "Bearer fictional-token",
  status: "blocked",
  next: vi.fn(),
  error: false,
  authError: false,
}));
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => ({ server: (handler: unknown) => handler }),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: { get: () => state.header } }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: {
      getUser: async () => ({
        data: { user: state.authError ? null : { id: "fictional-user" } },
        error: state.authError,
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { account_status: state.status }, error: state.error }),
        }),
      }),
    }),
  },
}));
import { enforceAccountAccess } from "./account-access.middleware";
const run = enforceAccountAccess as unknown as (arg: { next: () => unknown }) => Promise<unknown>;
beforeEach(() => {
  state.header = "Bearer fictional-token";
  state.status = "blocked";
  state.error = false;
  state.authError = false;
  state.next.mockClear();
});
describe("account access enforcement", () => {
  it("rejects blocked session before an app function can run", async () => {
    await expect(run({ next: state.next })).rejects.toThrow();
    expect(state.next).not.toHaveBeenCalled();
  });
  it("allows active sessions", async () => {
    state.status = "active";
    await run({ next: state.next });
    expect(state.next).toHaveBeenCalledOnce();
  });
  it("fails closed when status cannot be read", async () => {
    state.error = true;
    await expect(run({ next: state.next })).rejects.toThrow();
    expect(state.next).not.toHaveBeenCalled();
  });
  it("does not trust a forged bearer", async () => {
    state.authError = true;
    await expect(run({ next: state.next })).rejects.toThrow();
    expect(state.next).not.toHaveBeenCalled();
  });
  it("leaves unauthenticated public functions to their existing authorization", async () => {
    state.header = "";
    await run({ next: state.next });
    expect(state.next).toHaveBeenCalledOnce();
  });
});
