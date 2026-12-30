// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  status: "blocked",
  error: false,
  user: { id: "fictional" } as { id: string } | null,
  loading: false,
  pending: false,
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: state.user, loading: state.loading, signOut: vi.fn() }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey: string[] }) =>
    options.queryKey[0] === "account-access"
      ? { data: state.status, isError: state.error, isPending: state.pending }
      : { data: undefined },
}));
import { AccountAccessGate } from "./account-access-gate";
afterEach(() => {
  cleanup();
  state.status = "blocked";
  state.error = false;
  state.user = { id: "fictional" };
  state.loading = false;
  state.pending = false;
});
describe("blocked account workspace", () => {
  it("renders public content during server-side auth initialization", () => {
    state.user = null;
    state.loading = true;
    state.pending = true;
    const publicContent = vi.fn(() => null);
    renderToString(<AccountAccessGate>{publicContentComponent(publicContent)}</AccountAccessGate>);
    expect(publicContent).toHaveBeenCalledOnce();
  });
  it("keeps an identified account gated while its status is pending", () => {
    state.pending = true;
    render(
      <AccountAccessGate>
        <span>private content</span>
      </AccountAccessGate>,
    );
    expect(screen.queryByText("private content")).toBeNull();
  });
  it("keeps an identified account gated while authentication is refreshing", () => {
    state.loading = true;
    state.status = "active";
    render(
      <AccountAccessGate>
        <span>private content</span>
      </AccountAccessGate>,
    );
    expect(screen.queryByText("private content")).toBeNull();
  });
  it("does not mount private content for a blocked account", () => {
    render(
      <AccountAccessGate>
        <span>private content</span>
      </AccountAccessGate>,
    );
    expect(screen.queryByText("private content")).toBeNull();
  });
  it("does not grant access when account status lookup fails", () => {
    state.error = true;
    render(
      <AccountAccessGate>
        <span>private content</span>
      </AccountAccessGate>,
    );
    expect(screen.queryByText("private content")).toBeNull();
  });
  it("keeps active customer workspace available", () => {
    state.status = "active";
    render(
      <AccountAccessGate>
        <span>private content</span>
      </AccountAccessGate>,
    );
    expect(screen.queryByText("private content")).not.toBeNull();
  });
});

function publicContentComponent(Content: () => null) {
  return <Content />;
}
