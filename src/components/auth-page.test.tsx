// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthPage } from "./auth-page";
const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  user: null as { id: string } | null,
  signIn: vi.fn(async () => ({ error: null })),
  signUp: vi.fn(async () => ({ data: { session: null, user: null }, error: null })),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => state.navigate,
  Link: ({ to, children, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: state.user, loading: false }) }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/components/franco-brand", () => ({ FrancoBrand: () => null }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: vi.fn() } } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      signInWithPassword: state.signIn,
      signUp: state.signUp,
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { nextLevel: "aal1", currentLevel: "aal1" },
        }),
      },
    },
  },
}));
afterEach(() => {
  cleanup();
  state.navigate.mockClear();
  state.signIn.mockClear();
  state.signUp.mockClear();
  state.user = null;
  sessionStorage.clear();
  localStorage.clear();
});
describe("administrator login return", () => {
  it("returns to the BMs showcase through router navigation after password login", async () => {
    sessionStorage.setItem("franco-login-destination", "/bms-com-gastos");
    render(<AuthPage mode="login" />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "ficticio@example.invalid" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "ficticia-test-only" } });
    fireEvent.submit(
      screen.getByRole("button", { name: /^Entrar$/ }).closest("form") as HTMLFormElement,
    );
    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith({ to: "/bms-com-gastos", replace: true }),
    );
    expect(sessionStorage.getItem("franco-login-destination")).toBeNull();
  });
  it("resumes the showcase without asking an already authenticated user to login again", async () => {
    state.user = { id: "existing-session" };
    sessionStorage.setItem("franco-login-destination", "/bms-com-gastos");
    render(<AuthPage mode="login" />);
    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith({ to: "/bms-com-gastos", replace: true }),
    );
    expect(state.signIn).not.toHaveBeenCalled();
  });
});
describe("signup security UI", () => {
  const submit = (email: string) => {
    render(<AuthPage mode="cadastro" />);
    fireEvent.change(screen.getByLabelText("Usuário"), { target: { value: "tester" } });
    fireEvent.change(screen.getByLabelText("Celular"), { target: { value: "(11) 99999-9999" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: email } });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "ficticia-test-only" } });
    fireEvent.submit(
      screen.getByRole("button", { name: "Criar minha conta" }).closest("form") as HTMLFormElement,
    );
  };
  it("blocks an unsupported domain before requesting signup", async () => {
    submit("test@mailinator.com");
    await waitFor(() => expect(state.signUp).not.toHaveBeenCalled());
  });
  it("does not collect CPF and sends normalized phone with allowed email", async () => {
    submit("ficticio@gmail.com");
    expect(screen.queryByLabelText("CPF")).toBeNull();
    await waitFor(() =>
      expect(state.signUp).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "ficticio@gmail.com",
          options: expect.objectContaining({
            data: { username: "tester", phone: "+5511999999999" },
          }),
        }),
      ),
    );
  });
});
