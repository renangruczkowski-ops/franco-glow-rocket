// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./auth-context";

const state = vi.hoisted(() => ({
  listener: (_event: string, _session: unknown) => {},
  resolve: (_value: unknown) => {},
  clear: vi.fn(),
}));
const queryClient = { clear: state.clear };
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => queryClient }));
vi.mock("@/lib/security-activity", () => ({
  maskEmail: () => "masked",
  recordSecurityActivity: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: () =>
        new Promise((resolve) => {
          state.resolve = resolve;
        }),
      onAuthStateChange: (listener: typeof state.listener) => {
        state.listener = listener;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: {} }) }) }) }),
  },
}));
function Probe() {
  const { user, loading } = useAuth();
  return <output>{loading ? "loading" : (user?.id ?? "anonymous")}</output>;
}
function RecoveryProbe() {
  const { passwordRecovery } = useAuth();
  return <output>{String(passwordRecovery)}</output>;
}
afterEach(() => {
  cleanup();
  state.clear.mockClear();
});
describe("session preservation", () => {
  it("retains a password recovery event until the password is updated", async () => {
    render(
      <AuthProvider>
        <Probe />
        <RecoveryProbe />
      </AuthProvider>,
    );
    await act(async () => {
      state.listener("PASSWORD_RECOVERY", { user: { id: "recovery-user" } });
    });
    expect(screen.getByText("recovery-user")).toBeTruthy();
    expect(screen.getByText("true")).toBeTruthy();
    await act(async () => {
      state.listener("USER_UPDATED", { user: { id: "recovery-user" } });
    });
    expect(screen.getByText("false")).toBeTruthy();
  });
  it("does not overwrite authenticated events with a delayed initial result", async () => {
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await act(async () => {
      state.listener("SIGNED_IN", { user: { id: "admin-session" } });
    });
    await act(async () => {
      state.resolve({ data: { user: null } });
    });
    expect(screen.getByRole("status").textContent).toBe("admin-session");
  });
  it.each(["INITIAL_SESSION", "TOKEN_REFRESHED"])(
    "recognizes %s without waiting for another login",
    async (event) => {
      render(
        <AuthProvider>
          <Probe />
        </AuthProvider>,
      );
      await act(async () => {
        state.listener(event, { user: { id: "existing-session" } });
      });
      expect(screen.getByRole("status").textContent).toBe("existing-session");
    },
  );
  it("does not restore a signed-out user from a stale initial response", async () => {
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await act(async () => {
      state.listener("SIGNED_OUT", null);
      state.resolve({ data: { user: { id: "old-session" } } });
    });
    expect(screen.getByRole("status").textContent).toBe("anonymous");
    expect(state.clear).toHaveBeenCalledOnce();
  });
});
