import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  stocks: new Map<number, number>(),
  local: new Map<number, number>(),
  supplier: 100,
  shopcloneStock: 40,
  shopcloneFailure: "",
  refused: false,
  localFailure: false,
  writeFailure: false,
  recover: vi.fn(),
  fulfill: vi.fn(),
  writes: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "products")
        return {
          update: (row: { stock: number }) => ({
            eq: async (key: string, id: number) => {
              if (key !== "id") throw new Error("Unexpected product filter");
              if (id === 278 && state.writeFailure)
                return { error: { message: "fictional write error" } };
              state.writes(id, row.stock);
              state.stocks.set(id, row.stock);
              return { error: null };
            },
          }),
        };
      if (table === "inventory_items")
        return {
          select: () => ({
            eq: (key: string, id: number) => {
              if (key !== "product_id") throw new Error("Unexpected inventory filter");
              return {
                eq: async (statusKey: string, status: string) => {
                  if (statusKey !== "status" || status !== "available")
                    throw new Error("Unexpected inventory status");
                  if (id === 278 && state.localFailure)
                    return { count: null, error: { message: "fictional local error" } };
                  return { count: state.local.get(id) ?? 0, error: null };
                },
              };
            },
          }),
        };
      throw new Error(`Forbidden table in stock simulation: ${table}`);
    },
  },
}));
vi.mock("@/lib/asaas-sandbox.server", () => ({
  expireAsaasSandboxOrders: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/proxy-expiry.server", () => ({
  cancelStaleNoPixProxyOrders: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/sicoob.server", () => ({
  releaseExpiredProxyPix: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/clonezin.server", async (original) => ({
  ...(await original<object>()),
  recoverAllSupplierPurchases: state.recover,
  fulfillPaidSupplierOrders: state.fulfill,
}));

import { Route } from "@/routes/api/public/cron/asaas-expire";

type Callback = {
  options: { server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } } };
};
const callback = (token = "stock-test-cron") =>
  (Route as unknown as Callback).options.server.handlers.POST({
    request: new Request("http://localhost/api/public/cron/asaas-expire", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    }),
  });

beforeEach(() => {
  state.stocks.clear();
  state.local.clear();
  state.stocks.set(278, 500);
  state.supplier = 100;
  state.refused = false;
  state.localFailure = false;
  state.writeFailure = false;
  state.shopcloneStock = 40;
  state.shopcloneFailure = "";
  state.writes.mockClear();
  state.recover.mockReset().mockResolvedValue(undefined);
  state.fulfill.mockReset().mockResolvedValue(undefined);
  vi.stubEnv("LOVABLE_CRON_SECRET", "stock-test-cron");
  vi.stubEnv("LOVABLE_API_KEY", "fictional-gateway");
  vi.stubEnv("UDC_CLONEZIN_API_KEY", "fictional-instagram");
  vi.stubEnv("UDC_SHOPCLONE_API_KEY", "fictional-shopclone");
  vi.stubEnv("ASAAS_CHARGES_ENABLED", "false");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown, init?: RequestInit) => {
      if (init?.method !== "GET" || !String(input).includes("/api/product.php?product=")) {
        throw new Error("Purchases and non-product requests forbidden");
      }
      const instagram = String(input).includes("product=49250");
      if (instagram && state.refused) return new Response("simulated refusal", { status: 401 });
      if (!instagram && state.shopcloneFailure === "timeout")
        throw new DOMException("Timed out", "TimeoutError");
      if (!instagram && state.shopcloneFailure === "http")
        return new Response("Unavailable", { status: 503 });
      if (!instagram && state.shopcloneFailure === "invalid")
        return Response.json({ status: "success", product: [{ id: 4302, amount: "invalid" }] });
      return Response.json({
        status: "success",
        product: [
          {
            id: instagram ? 49250 : 4302,
            name: "Fictional product",
            amount: instagram ? state.supplier : state.shopcloneStock,
            min: 1,
            max: 1000,
          },
        ],
      });
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Scheduled callback: real stock synchronization with isolated inputs", () => {
  it("keeps old profiles equal to supplier decreases, increases and confirmed zero", async () => {
    for (const quantity of [1612, 1600, 1700, 0]) {
      state.shopcloneStock = quantity;
      expect((await callback()).status).toBe(200);
      expect(state.stocks.get(279)).toBe(quantity);
    }
    expect(fetch).toHaveBeenCalledTimes(8);
  });

  it.each(["timeout", "http", "invalid"])(
    "preserves 1612 old profiles on %s and updates after recovery",
    async (failure) => {
      state.stocks.set(279, 1612);
      state.shopcloneFailure = failure;
      const result = await (await callback()).json();
      const reason = { timeout: "network", http: "http_503", invalid: "invalid_response" }[failure];
      expect(result.supplierStock).toContainEqual({
        productId: 279,
        status: "unavailable",
        reason,
      });
      expect(state.stocks.get(279)).toBe(1612);
      expect(state.writes).not.toHaveBeenCalledWith(279, expect.anything());
      state.shopcloneFailure = "";
      state.shopcloneStock = 1600;
      await callback();
      expect(state.stocks.get(279)).toBe(1600);
    },
  );

  it("updates Instagram on provider decrease, increase and zero", async () => {
    for (const quantity of [100, 30, 180, 0]) {
      state.supplier = quantity;
      expect((await callback()).status).toBe(200);
      expect(state.stocks.get(278)).toBe(quantity);
      expect(state.writes).toHaveBeenLastCalledWith(279, 40);
      expect(state.writes).toHaveBeenCalledWith(278, quantity);
    }
    expect(fetch).toHaveBeenCalledTimes(8);
  });

  it("adds ready local units without creating or consuming inventory", async () => {
    state.local.set(278, 7);
    state.supplier = 30;
    await callback();
    expect(state.stocks.get(278)).toBe(37);
    state.supplier = 0;
    await callback();
    expect(state.stocks.get(278)).toBe(7);
    expect(state.local.get(278)).toBe(7);
  });

  it("preserves last stock after supplier refusal and recovers next tick", async () => {
    state.refused = true;
    const result = await (await callback()).json();
    expect(result.supplierStock).toEqual([
      { productId: 278, status: "unavailable", reason: "http_401" },
      { productId: 279, status: "updated", stock: 40 },
    ]);
    expect(state.stocks.get(278)).toBe(500);
    expect(state.writes).not.toHaveBeenCalledWith(278, expect.anything());
    expect(state.stocks.get(279)).toBe(40);
    state.refused = false;
    state.supplier = 90;
    await callback();
    expect(state.stocks.get(278)).toBe(90);
  });

  it.each(["recover", "fulfill"] as const)(
    "updates and reports stock despite %s failure",
    async (stage) => {
      state[stage].mockRejectedValue(new Error("fictional unrelated failure"));
      state.supplier = 73;
      const result = await (await callback()).json();
      expect(state.stocks.get(278)).toBe(73);
      expect(result.supplierStock).toEqual([
        { productId: 278, status: "updated", stock: 73 },
        { productId: 279, status: "updated", stock: 40 },
      ]);
    },
  );

  it.each(["localFailure", "writeFailure"] as const)(
    "reports %s without publishing a wrong stock or stopping other products",
    async (stage) => {
      state[stage] = true;
      const result = await (await callback()).json();
      expect(state.stocks.get(278)).toBe(500);
      expect(result.supplierStock).toEqual([
        { productId: 278, status: "failed" },
        { productId: 279, status: "updated", stock: 40 },
      ]);
      state[stage] = false;
      await callback();
      expect(state.stocks.get(278)).toBe(100);
    },
  );

  it("unauthenticated callback never reads suppliers or writes stock", async () => {
    expect((await callback("wrong")).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
    expect(state.writes).not.toHaveBeenCalled();
    expect(state.recover).not.toHaveBeenCalled();
    expect(state.fulfill).not.toHaveBeenCalled();
  });
});
