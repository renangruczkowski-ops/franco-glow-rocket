import { describe, it, expect, vi, beforeEach } from "vitest";
const state = vi.hoisted(() => ({ fail: "", db: { from: vi.fn() } }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: (fn: any) => fn,
  createServerFn: () => {
    const b: any = { middleware: () => b, inputValidator: () => b, handler: (fn: any) => fn };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/section-visibility.functions", () => ({
  requireContentAdmin: async () => state.db,
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state.db }));
import { getNotionSyncStatus } from "./notion-sync.functions";
import { binanceRate, binanceAvailability } from "./binance.server";
beforeEach(() => {
  state.db.from.mockImplementation((table: string) => {
    const result = {
      data: table === "site_settings" ? null : [],
      count: 0,
      error: table === state.fail ? { message: "isolated failure" } : null,
    };
    const q: any = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      not: () => q,
      maybeSingle: async () => result,
      then: (resolve: any) => Promise.resolve(result).then(resolve),
    };
    return q;
  });
});
describe("Admin reads never conceal failures", () => {
  it.each([
    "site_settings",
    "notion_sync_runs",
    "notion_sync_conflicts",
    "bm_stock",
    "notion_sync_items",
  ])("Notion rejects failed %s instead of empty data", async (table) => {
    state.fail = table;
    await expect((getNotionSyncStatus as any)({ context: {} })).rejects.toThrow(
      "Não foi possível carregar",
    );
  });
  it("Binance rate failure is not an undefined rate", async () => {
    state.fail = "site_settings";
    await expect(binanceRate()).rejects.toThrow("Não foi possível carregar");
  });
  it("Binance method failure is not a disabled method", async () => {
    state.fail = "payment_methods";
    await expect(binanceAvailability()).rejects.toThrow("Não foi possível carregar");
  });
});
