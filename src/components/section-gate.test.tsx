// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SectionGate } from "./section-gate";
const state = vi.hoisted(() => ({
  user: { id: "test-user" } as { id: string } | null,
  admin: false,
  pending: false,
  error: false,
  retry: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: "/bms-com-gastos" }),
  Link: ({ to, children, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ isPending: false }) }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: state.user, loading: false }) }));
vi.mock("@/lib/use-admin-identity", () => ({
  useAdminIdentity: () => ({ isAdmin: state.admin }),
  useAdminIdentityStatus: () => ({
    isPending: state.pending,
    isError: state.error,
    isFetching: false,
    refetch: state.retry,
  }),
}));
vi.mock("@/lib/section-visibility", () => ({
  sectionForPath: () => "bms-com-gastos",
  useSectionVisibility: () => ({ ready: true, isVisible: () => false }),
}));
vi.mock("@/lib/proxy.functions", () => ({ getProxyQaAccess: vi.fn() }));
vi.mock("@/components/site-header", () => ({ SiteHeader: () => null }));
vi.mock("@/components/site-footer", () => ({ SiteFooter: () => null }));
vi.mock("@/components/proxy-access-diagnostic", () => ({ ProxyAccessDiagnostic: () => null }));
afterEach(() => {
  cleanup();
  state.user = { id: "test-user" };
  state.admin = false;
  state.pending = false;
  state.error = false;
  state.retry.mockClear();
});
describe("hidden BMs showcase access", () => {
  it("allows a server-confirmed administrator", () => {
    state.admin = true;
    render(
      <SectionGate>
        <span>private-showcase</span>
      </SectionGate>,
    );
    expect(screen.queryByText("private-showcase")).not.toBeNull();
  });
  it.each([true, false])("blocks a customer/visitor (signed in: %s)", (signedIn) => {
    if (!signedIn) state.user = null;
    render(
      <SectionGate>
        <span>private-showcase</span>
      </SectionGate>,
    );
    expect(screen.queryByText("private-showcase")).toBeNull();
  });
  it("keeps content blocked on identity failure and allows retry", () => {
    state.error = true;
    const view = render(
      <SectionGate>
        <span>private-showcase</span>
      </SectionGate>,
    );
    expect(screen.queryByText("private-showcase")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(state.retry).toHaveBeenCalledOnce();
    state.error = false;
    state.admin = true;
    view.rerender(
      <SectionGate>
        <span>private-showcase</span>
      </SectionGate>,
    );
    expect(screen.queryByText("private-showcase")).not.toBeNull();
  });
});
