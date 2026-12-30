import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  attempt: {} as Record<string, unknown>,
  order: {} as Record<string, unknown>,
  rpc: vi.fn(),
  proof: [] as unknown[],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const b: any = {
        select: () => b,
        eq: () => b,
        lte: () => b,
        limit: () => b,
        insert: async () => ({ error: null }),
        update: () => b,
        maybeSingle: async () => ({ data: state.attempt }),
        single: async () => ({ data: state.order }),
        then: (resolve: any) =>
          resolve({ data: table === "order_events" ? state.proof : null, error: null }),
      };
      return b;
    },
    rpc: state.rpc,
  },
}));
import { applyAsaasOrderPayment, type AsaasOrderCfg } from "./asaas-order-core.server";
import { asaasProd } from "./asaas-production.server";
const start = Date.parse("2026-10-10T12:00:00Z");
const payment = { id: "pay1", status: "RECEIVED", value: 5, externalReference: "order:o1" };
const cfg = (): AsaasOrderCfg => ({
  environment: "production",
  prefix: "asaas-prd:",
  label: "Asaas PRODUÇÃO",
  client: { getPayment: vi.fn().mockResolvedValue(payment), deletePayment: vi.fn() },
});
beforeEach(() => {
  state.attempt = {
    id: "a1",
    order_id: "o1",
    amount_cents: 500,
    environment: "production",
    status: "pending",
    created_at: new Date(start).toISOString(),
  };
  state.order = {
    id: "o1",
    environment: "production",
    status: "awaiting_payment",
    total_cents: 500,
  };
  state.proof = [];
  state.rpc.mockReset().mockResolvedValue({ data: "delivered", error: null });
});
describe("Asaas production isolated adapter", () => {
  it("exact payment invokes atomic confirmation then original-unit completion", async () => {
    await applyAsaasOrderPayment(cfg(), "pay1", start + 1000);
    expect(state.rpc.mock.calls.map((c) => c[0])).toEqual([
      "pix_confirm_order_service",
      "asaas_retry_digital_delivery_service",
    ]);
  });
  it("confirmed repeat retries delivery only, never charges or confirms twice", async () => {
    state.attempt["status"] = "confirmed";
    await applyAsaasOrderPayment(cfg(), "pay1");
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc.mock.calls[0]?.[0]).toBe("asaas_retry_digital_delivery_service");
  });
  it("wrong amount never delivers", async () => {
    const c = cfg();
    vi.mocked(c.client.getPayment).mockResolvedValue({ ...payment, value: 6 });
    expect((await applyAsaasOrderPayment(c, "pay1", start + 1000)).result).toBe("amount_mismatch");
    expect(state.rpc.mock.calls.map((c) => c[0])).toEqual(["asaas_hold_payment_review_service"]);
  });
  it("environment mismatch never calls provider", async () => {
    state.attempt["environment"] = "sandbox";
    const c = cfg();
    expect((await applyAsaasOrderPayment(c, "pay1")).result).toBe("environment_mismatch");
    expect(c.client.getPayment).not.toHaveBeenCalled();
  });
  it("late notice without proof holds original reservations, no cancel or delivery", async () => {
    expect((await applyAsaasOrderPayment(cfg(), "pay1", start + 181000)).result).toBe(
      "late_manual_review",
    );
    expect(state.rpc.mock.calls.map((c) => c[0])).toEqual(["asaas_hold_payment_review_service"]);
  });
  it("late notice with persisted in-time proof confirms", async () => {
    state.proof = [{ id: "proof" }];
    await applyAsaasOrderPayment(cfg(), "pay1", start + 181000);
    expect(state.rpc.mock.calls[0]?.[0]).toBe("pix_confirm_order_service");
  });
  it("delayed notification accepts timezone-qualified authenticated payment time", async () => {
    const c = cfg();
    c.client.paymentTime = vi.fn().mockResolvedValue(start + 1000);
    await applyAsaasOrderPayment(c, "pay1", start + 181000);
    expect(state.rpc.mock.calls[0]?.[0]).toBe("pix_confirm_order_service");
  });
  it("provider outage leaves stock untouched and allows recovery", async () => {
    const c = cfg();
    vi.mocked(c.client.getPayment).mockRejectedValueOnce(new Error("outage"));
    await expect(applyAsaasOrderPayment(c, "pay1", start + 1000)).rejects.toThrow();
    expect(state.rpc).not.toHaveBeenCalled();
    await applyAsaasOrderPayment(cfg(), "pay1", start + 1000);
    expect(state.rpc.mock.calls[0]?.[0]).toBe("pix_confirm_order_service");
  });
  it("disabled charges block before any network call", async () => {
    vi.stubEnv("ASAAS_CHARGES_ENABLED", "false");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(() => asaasProd.createPix("c", 500, "o", "test")).toThrow("desligadas");
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
