// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SupplierProfilePanel, SupplierSettingsCard } from "./admin-supplier-panel";

const state = vi.hoisted(() => ({ error: new Error("Failed to fetch"), retry: vi.fn() }));
vi.mock("@tanstack/react-start", async (orig) => ({
  ...(await orig<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    isError: true,
    isPending: false,
    isFetching: false,
    error: state.error,
    refetch: state.retry,
  }),
  useMutation: () => ({ isPending: false, mutate: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/lib/admin-supplier.functions", () => ({
  getSupplierProfile: vi.fn(),
  getSupplierSettings: vi.fn(),
  setCouponOwner: vi.fn(),
  setCouponProductRules: vi.fn(),
  setSupplierEligibleCategories: vi.fn(),
  setSupplierProfile: vi.fn(),
}));
afterEach(() => {
  cleanup();
  state.retry.mockClear();
});
describe("optional supplier sections", () => {
  it.each(["profile", "settings"])("%s preserves retry on transport failure", (kind) => {
    state.error = new TypeError("Failed to fetch");
    render(kind === "profile" ? <SupplierProfilePanel userId="test" /> : <SupplierSettingsCard />);
    fireEvent.click(screen.getByRole("button"));
    expect(state.retry).toHaveBeenCalledTimes(1);
  });
  it.each(["profile", "settings"])("%s hides controls only on confirmed denial", (kind) => {
    state.error = new Error("Somente Super Admin.");
    render(kind === "profile" ? <SupplierProfilePanel userId="test" /> : <SupplierSettingsCard />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(state.retry).not.toHaveBeenCalled();
  });
});
