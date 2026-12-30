import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const s = vi.hoisted(() => ({
  events: new Map<string, string>(),
  apply: vi.fn(),
  reconcile: vi.fn(),
  rpc: vi.fn(),
  transaction: {} as Record<string, unknown>,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: s.rpc,
    from: (table: string) => {
      let eventId = "";
      let changes: Record<string, unknown> = {};
      const b: any = {
        select: () => b,
        eq: (k: string, v: string) => {
          if (k === "event_id") eventId = v;
          return b;
        },
        insert: async (row: any) => {
          if (s.events.has(row.event_id)) return { error: { code: "23505" } };
          s.events.set(row.event_id, row.status);
          return { error: null };
        },
        update: (row: any) => {
          changes = row;
          return b;
        },
        single: async () => ({ data: { status: s.events.get(eventId) }, error: null }),
        maybeSingle: async () => ({
          data: table === "payment_attempts" ? { id: "a" } : null,
          error: null,
        }),
        then: (resolve: any) => {
          if (eventId) {
            s.events.set(eventId, String(changes["status"]));
            if (changes["event_id"]) {
              s.events.delete(eventId);
              s.events.set(String(changes["event_id"]), String(changes["status"]));
            }
          }
          return resolve({ error: null });
        },
      };
      return b;
    },
  },
}));
vi.mock("@/lib/asaas.server", () => ({ asaas: {}, applyAsaasPayment: vi.fn() }));
vi.mock("@/lib/asaas-sandbox.server", () => ({
  expireAsaasSandboxOrders: vi.fn().mockResolvedValue([]),
}));
// Existing authentication tests isolate processing; scope is covered in its dedicated regression suite.
vi.mock("@/lib/asaas-controlled-test.server", () => ({
  mayProcessAsaasControlledTest: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/asaas-production.server", async (original) => ({
  ...(await original<object>()),
  applyAsaasProductionOrder: s.apply,
  reconcileAsaasProductionOrders: s.reconcile,
}));
import { Route as webhook } from "@/routes/api/public/webhooks/asaas";
import { Route as cron } from "@/routes/api/public/cron/asaas-expire";
import { PRODUCTION_ORDER_CFG } from "./asaas-production.server";
const post = (route: any, request: Request) => route.options.server.handlers.POST({ request });
const event = () =>
  new Request("http://localhost/api/public/webhooks/asaas", {
    method: "POST",
    headers: { "asaas-access-token": "isolated-webhook-token" },
    body: JSON.stringify({
      id: "evt-isolated",
      event: "PAYMENT_RECEIVED",
      payment: { id: "pay-isolated" },
    }),
  });
beforeEach(() => {
  s.events.clear();
  s.apply.mockReset().mockResolvedValue({ result: "completed" });
  s.reconcile.mockReset().mockResolvedValue([]);
  s.rpc.mockReset().mockResolvedValue({ error: null });
  vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "isolated-webhook-token");
  vi.stubEnv("LOVABLE_CRON_SECRET", "isolated-cron-token");
  vi.stubEnv("ASAAS_ENVIRONMENT", "production");
  vi.stubEnv("ASAAS_CHARGES_ENABLED", "false");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("new endpoint authentication and retry paths (isolated)", () => {
  it("invalid webhook token is rejected before persistence or delivery", async () => {
    const r = await post(
      webhook,
      new Request("http://localhost", {
        method: "POST",
        headers: { "asaas-access-token": "wrong" },
      }),
    );
    expect(r.status).toBe(401);
    expect(s.events.size).toBe(0);
    expect(s.apply).not.toHaveBeenCalled();
  });
  it("completed event repetition never invokes delivery again", async () => {
    expect((await post(webhook, event())).status).toBe(200);
    expect(await (await post(webhook, event())).json()).toEqual({ ok: true, duplicate: true });
    expect(s.apply).toHaveBeenCalledTimes(1);
  });
  it("failure then same event retry processes once successfully and later repeats skip", async () => {
    s.apply.mockRejectedValueOnce(new Error("isolated outage"));
    expect((await post(webhook, event())).status).toBe(500);
    expect((await post(webhook, event())).status).toBe(200);
    await post(webhook, event());
    expect(s.apply).toHaveBeenCalledTimes(2);
  });
  it("invalid cron token rejected before processing", async () => {
    const r = await post(
      cron,
      new Request("http://localhost", {
        method: "POST",
        headers: { authorization: "Bearer wrong" },
      }),
    );
    expect(r.status).toBe(401);
    expect(s.reconcile).not.toHaveBeenCalled();
  });
  it("valid cron token remains inert with charges disabled", async () => {
    const r = await post(
      cron,
      new Request("http://localhost", {
        method: "POST",
        headers: { authorization: "Bearer isolated-cron-token" },
      }),
    );
    expect(await r.json()).toMatchObject({ ok: true, disabled: true });
    expect(s.reconcile).not.toHaveBeenCalled();
    expect(s.rpc).not.toHaveBeenCalled();
  });
  it("enabled isolated callback processes bounded queue and drains", async () => {
    vi.stubEnv("ASAAS_CHARGES_ENABLED", "true");
    const r = await post(
      cron,
      new Request("http://localhost", {
        method: "POST",
        headers: { authorization: "Bearer isolated-cron-token" },
      }),
    );
    expect(r.status).toBe(200);
    expect(s.reconcile).toHaveBeenCalledWith(4);
    expect(s.rpc).toHaveBeenCalledWith("asaas_prd_expiry_disarm_if_drained");
  });
  it.each(["2026-10-09 15:37:00", "2026-10-09T18:37Z", "2026-10-09"])(
    "ambiguous or insufficient timestamp %s stays without proof",
    async (effectiveDate) => {
      vi.stubEnv("ASAAS_API_KEY", "isolated-api");
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              id: "tx",
              payment: "p",
              status: "DONE",
              type: "CREDIT",
              value: 5,
              refundedValue: 0,
              effectiveDate,
            }),
          ),
        ),
      );
      expect(
        await PRODUCTION_ORDER_CFG.client.paymentTime?.({
          id: "p",
          pixTransaction: "tx",
          value: 5,
          status: "RECEIVED",
          externalReference: "order:o",
        }),
      ).toBeNull();
    },
  );
  it("offset and seconds use conservative end-of-second bound", async () => {
    vi.stubEnv("ASAAS_API_KEY", "isolated-api");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            id: "tx",
            payment: "p",
            status: "DONE",
            type: "CREDIT",
            value: 5,
            refundedValue: 0,
            effectiveDate: "2026-10-09T15:37:00-03:00",
          }),
        ),
      ),
    );
    expect(
      await PRODUCTION_ORDER_CFG.client.paymentTime?.({
        id: "p",
        pixTransaction: "tx",
        value: 5,
        status: "RECEIVED",
        externalReference: "order:o",
      }),
    ).toBe(Date.parse("2026-10-09T18:37:00Z") + 999);
  });
});
