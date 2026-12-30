import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  scope: null as unknown,
  public: false,
  active: true,
  admin: true,
  amount: 50,
  paymentOrder: "11111111-1111-4111-8111-111111111111",
  quantity: 4,
  events: new Map<string, Record<string, unknown>>(),
  tables: [] as string[],
  rpc: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: s.rpc,
    from: (table: string) => {
      s.tables.push(table);
      let eventId = "";
      let changes: Record<string, unknown> | null = null;
      const result = () => ({
        error: null,
        data:
          table === "site_settings"
            ? s.scope
              ? { value: s.scope, is_public: s.public }
              : null
            : table === "orders"
              ? {
                  user_id: "22222222-2222-4222-8222-222222222222",
                  environment: "production",
                  total_cents: s.amount,
                  created_at: "2026-10-10T10:00:01Z",
                }
              : table === "profiles"
                ? { account_status: s.active ? "active" : "blocked" }
                : table === "user_roles"
                  ? s.admin
                    ? [{ role: "super_admin" }]
                    : []
                  : table === "order_items"
                    ? [{ product_id: 12, quantity: s.quantity }]
                    : table === "payment_attempts"
                      ? {
                          order_id: s.paymentOrder,
                          environment: "production",
                          method: "pix",
                          amount_cents: 50,
                        }
                      : table === "payment_webhook_events"
                        ? s.events.get(eventId)
                        : null,
      });
      const b: any = {
        select: () => b,
        in: () => b,
        eq: (k: string, v: string) => {
          if (k === "event_id") eventId = v;
          return b;
        },
        maybeSingle: async () => result(),
        single: async () => result(),
        insert: async (row: Record<string, unknown>) => {
          const id = String(row["event_id"]);
          if (s.events.has(id)) return { error: { code: "23505" } };
          s.events.set(id, row);
          return { error: null };
        },
        update: (row: Record<string, unknown>) => {
          changes = row;
          return b;
        },
        then: (resolve: (v: unknown) => unknown) => {
          if (changes && table === "payment_webhook_events")
            s.events.set(eventId, { ...s.events.get(eventId), ...changes });
          return resolve(result());
        },
      };
      return b;
    },
  },
}));
import { mayProcessAsaasControlledTest } from "./asaas-controlled-test.server";
import { createOrderAsaasPix, reconcileAsaasProductionOrders } from "./asaas-production.server";
import { Route } from "@/routes/api/public/webhooks/asaas";
const orderId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
beforeEach(() => {
  s.scope = {
    orderId,
    userId,
    amountCents: 50,
    authorizedAt: "2026-10-10T10:00:00Z",
    items: [{ productId: 12, quantity: 4 }],
  };
  s.public = false;
  s.active = true;
  s.admin = true;
  s.amount = 50;
  s.quantity = 4;
  s.paymentOrder = orderId;
  s.events.clear();
  s.tables = [];
  s.rpc.mockReset();
  vi.stubEnv("ASAAS_ENVIRONMENT", "production");
  vi.stubEnv("ASAAS_CHARGES_ENABLED", "true");
  vi.stubEnv("ASAAS_API_KEY", "isolated-only");
  vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "isolated-only");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("No provider call allowed in these tests");
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("restricted Admin test (new isolated coverage only)", () => {
  it("accepts only the exact Admin order and persisted payment", async () => {
    expect(await mayProcessAsaasControlledTest({ orderId, userId })).toBe(true);
    expect(await mayProcessAsaasControlledTest({ paymentId: "isolated" })).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("allows normal processing when no scope is configured", async () => {
    s.scope = null;
    expect(await mayProcessAsaasControlledTest({ orderId, userId })).toBe(true);
    expect(await mayProcessAsaasControlledTest({ paymentId: "any-payment" })).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(["public", "blocked", "not-admin", "amount", "quantity", "other-payment", "off"])(
    "fails closed for %s",
    async (reason) => {
      if (reason === "public") s.public = true;
      if (reason === "blocked") s.active = false;
      if (reason === "not-admin") s.admin = false;
      if (reason === "amount") s.amount = 99;
      if (reason === "quantity") s.quantity = 3;
      if (reason === "other-payment") s.paymentOrder = "historical";
      if (reason === "off") vi.stubEnv("ASAAS_CHARGES_ENABLED", "false");
      expect(await mayProcessAsaasControlledTest({ paymentId: "isolated" })).toBe(false);
      expect(fetch).not.toHaveBeenCalled();
    },
  );
  it("preserves old repeated events without payment/top-up/stock writes or provider reads", async () => {
    s.scope = {
      ...(s.scope as Record<string, unknown>),
      orderId: "33333333-3333-4333-8333-333333333333",
    };
    const request = () =>
      new Request("https://local/api/public/webhooks/asaas", {
        method: "POST",
        headers: { "asaas-access-token": "isolated-only" },
        body: JSON.stringify({
          id: "old-event",
          event: "PAYMENT_RECEIVED",
          payment: { id: "old-payment" },
        }),
      });
    const handler = (Route as any).options.server.handlers.POST;
    for (let i = 0; i < 2; i++)
      expect(await (await handler({ request: request() })).json()).toEqual({
        ok: true,
        preserved: true,
      });
    expect(s.events.size).toBe(1);
    expect(s.events.get("asaas:old-event")?.["status"]).toBe("received");
    expect(
      s.tables.every((table) =>
        ["payment_webhook_events", "site_settings", "payment_attempts"].includes(table),
      ),
    ).toBe(true);
    expect(s.rpc).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("refuses unauthorized creation before provider/stock operations", async () => {
    s.scope = {
      ...(s.scope as Record<string, unknown>),
      orderId: "33333333-3333-4333-8333-333333333333",
    };
    await expect(createOrderAsaasPix({ userId }, orderId)).rejects.toThrow("restrito");
    expect(s.rpc).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("reconciliation skips old or unapproved orders before writes or GET", async () => {
    s.scope = {
      ...(s.scope as Record<string, unknown>),
      orderId: "33333333-3333-4333-8333-333333333333",
    };
    s.rpc.mockResolvedValue({
      error: null,
      data: [
        {
          id: "old",
          order_id: "other",
          external_reference: "asaas-prd-pending:old",
          amount_cents: 50,
        },
      ],
    });
    expect(await reconcileAsaasProductionOrders(4)).toEqual([{ result: "restricted_test" }]);
    expect(fetch).not.toHaveBeenCalled();
    expect(s.tables).toEqual(["site_settings"]);
  });
});
