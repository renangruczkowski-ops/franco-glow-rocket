// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/reset-password";

const state = vi.hoisted(() => ({
  session: null as null | { access_token: string; user: { id: string } },
  verifiedUser: null as null | { id: string },
  recovery: false,
  update: vi.fn(async () => ({ error: null })),
  navigate: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => state.navigate,
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ passwordRecovery: state.recovery }) }));
vi.mock("@/components/franco-brand", () => ({ FrancoBrand: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: state.session }, error: null }),
      getUser: async () => ({ data: { user: state.verifiedUser }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      updateUser: state.update,
    },
  },
}));
const Page = Route.options.component as ComponentType;
afterEach(() => {
  cleanup();
  state.session = null;
  state.verifiedUser = null;
  state.recovery = false;
  state.update.mockClear();
  state.navigate.mockClear();
  window.history.replaceState({}, "", "/reset-password");
});
function emailSession() {
  state.session = {
    access_token: `test.${btoa(JSON.stringify({ amr: [{ method: "otp" }] }))}.test`,
    user: { id: "email-owner" },
  };
  state.verifiedUser = { id: "email-owner" };
}
describe("password link page", () => {
  it("enables an accepted email link after Auth removes its hash, then saves the password", async () => {
    emailSession();
    render(<Page />);
    const input = screen.getByLabelText("Nova senha") as HTMLInputElement;
    await waitFor(() => expect(input.disabled).toBe(false));
    fireEvent.change(input, { target: { value: "test-only-password" } });
    fireEvent.submit(screen.getByRole("button", { name: "Salvar nova senha" }).closest("form")!);
    await waitFor(() =>
      expect(state.update).toHaveBeenCalledWith({ password: "test-only-password" }),
    );
    expect(state.navigate).toHaveBeenCalledWith({ to: "/login" });
  });
  it("does not authorize a URL type alone", async () => {
    window.history.replaceState({}, "", "/reset-password#type=invite");
    render(<Page />);
    await screen.findByText(/Não foi possível validar este link/);
    expect((screen.getByLabelText("Nova senha") as HTMLInputElement).disabled).toBe(true);
    expect(state.update).not.toHaveBeenCalled();
  });
  it("rejects a session that cannot be validated as its owner", async () => {
    emailSession();
    state.verifiedUser = null;
    render(<Page />);
    await screen.findByText(/Não foi possível validar este link/);
    expect((screen.getByLabelText("Nova senha") as HTMLInputElement).disabled).toBe(true);
  });
  it("uses the recovery event retained by the root even when the hash and AMR are absent", async () => {
    emailSession();
    state.session!.access_token = "test.invalid.test";
    state.recovery = true;
    render(<Page />);
    await waitFor(() =>
      expect((screen.getByLabelText("Nova senha") as HTMLInputElement).disabled).toBe(false),
    );
  });
});
