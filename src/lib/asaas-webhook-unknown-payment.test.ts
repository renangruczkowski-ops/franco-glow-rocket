import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  events: new Map<string, string>(),
  apply: vi.fn(),
  getPayment: vi.fn(),
  attempt: null as null | { id: string },
  topup: null as null | { id: string },
  applyTopup: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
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
          data:
            table === "payment_attempts" ? s.attempt : table === "wallet_topups" ? s.topup : null,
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

vi.mock("@/lib/asaas.server", async (original) => {
  const mod = await original<object>();
  return { ...mod, asaas: { getPayment: s.getPayment }, applyAsaasPayment: s.applyTopup };
});
vi.mock("@/lib/asaas-controlled-test.server", () => ({
  mayProcessAsaasControlledTest: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/asaas-production.server", () => ({ applyAsaasProductionOrder: s.apply }));

import { Route as webhook } from "@/routes/api/public/webhooks/asaas";
import { AsaasError } from "@/lib/asaas.server";

const post = (request: Request) => (webhook as any).options.server.handlers.POST({ request });
const event = (paymentId = "pay-test") =>
  new Request("http://localhost/api/public/webhooks/asaas", {
    method: "POST",
    headers: { "asaas-access-token": "isolated-webhook-token" },
    body: JSON.stringify({
      id: "evt-isolated",
      event: "PAYMENT_RECEIVED",
      payment: { id: paymentId },
    }),
  });

beforeEach(() => {
  s.events.clear();
  s.attempt = null;
  s.topup = null;
  s.applyTopup.mockReset().mockResolvedValue({ matched: true, changed: true });
  s.apply.mockReset().mockResolvedValue({ result: "completed" });
  s.getPayment.mockReset();
  vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "isolated-webhook-token");
  vi.stubEnv("ASAAS_ENVIRONMENT", "production");
  vi.stubEnv("ASAAS_CHARGES_ENABLED", "false");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("webhook Asaas: pagamento sem pedido na loja", () => {
  it("evento de teste (pagamento inexistente no Asaas) é ignorado com 200, sem processar nada", async () => {
    s.getPayment.mockRejectedValue(new AsaasError("not found", "http", 404));
    const r = await post(event());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, ignored: true });
    expect(s.events.get("asaas:evt-isolated")).toBe("ignored");
    expect(s.apply).not.toHaveBeenCalled();
  });

  it("pagamento legítimo (tentativa existente) é processado normalmente", async () => {
    s.attempt = { id: "a" };
    const r = await post(event());
    expect(r.status).toBe(200);
    expect(s.events.get("asaas:evt-isolated")).toBe("processed");
    expect(s.apply).toHaveBeenCalledTimes(1);
    expect(s.getPayment).not.toHaveBeenCalled();
  });

  it("evento repetido após ignorado não reprocessa", async () => {
    s.getPayment.mockRejectedValue(new AsaasError("not found", "http", 404));
    expect((await post(event())).status).toBe(200);
    const again = await post(event());
    expect(await again.json()).toEqual({ ok: true, duplicate: true });
    expect(s.getPayment).toHaveBeenCalledTimes(1);
  });

  it("falha temporária na API do Asaas mantém erro 500 e libera nova tentativa", async () => {
    s.getPayment.mockRejectedValue(new AsaasError("Sem resposta do Asaas.", "network"));
    const r = await post(event());
    expect(r.status).toBe(500);
    expect(s.apply).not.toHaveBeenCalled();
    // O id original foi liberado: uma nova tentativa do mesmo evento é processada (não cai em "repetido").
    s.getPayment.mockRejectedValue(new AsaasError("not found", "http", 404));
    expect((await post(event())).status).toBe(200);
    expect(s.getPayment).toHaveBeenCalledTimes(2);
  });

  it("cobrança externa à loja (sem referência de pedido) é ignorada com 200, sem tocar em pedidos", async () => {
    s.getPayment.mockResolvedValue({
      id: "pay-test",
      status: "RECEIVED",
      value: 10,
      billingType: "PIX",
      externalReference: null,
    });
    const r = await post(event());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, ignored: true });
    expect(s.events.get("asaas:evt-isolated")).toBe("ignored");
    expect(s.apply).not.toHaveBeenCalled();
  });

  it("cobrança externa com referência que não é de pedido também é ignorada", async () => {
    s.getPayment.mockResolvedValue({
      id: "pay-test",
      status: "RECEIVED",
      value: 10,
      billingType: "PIX",
      externalReference: "manual-panel-123",
    });
    const r = await post(event());
    expect(r.status).toBe(200);
    expect(s.events.get("asaas:evt-isolated")).toBe("ignored");
    expect(s.apply).not.toHaveBeenCalled();
  });

  it("pagamento com referência de pedido mas sem tentativa na loja mantém erro 500 (inconsistência real)", async () => {
    s.getPayment.mockResolvedValue({
      id: "pay-test",
      status: "RECEIVED",
      value: 10,
      billingType: "PIX",
      externalReference: "order:9f0e2d1c-0000-0000-0000-000000000000",
    });
    const r = await post(event());
    expect(r.status).toBe(500);
    expect(s.apply).not.toHaveBeenCalled();
  });

  it("token inválido continua recusado antes de qualquer persistência", async () => {
    const r = await post(
      new Request("http://localhost", {
        method: "POST",
        headers: { "asaas-access-token": "wrong" },
      }),
    );
    expect(r.status).toBe(401);
    expect(s.events.size).toBe(0);
  });

  it("recarga de saldo paga é relida no Asaas e enviada para liberação (não é ignorada)", async () => {
    s.topup = { id: "t1" };
    const paid = {
      id: "pay-test",
      status: "RECEIVED",
      value: 780,
      billingType: "PIX",
      externalReference: null,
    };
    s.getPayment.mockResolvedValue(paid);
    const r = await post(event());
    expect(r.status).toBe(200);
    expect(s.events.get("asaas:evt-isolated")).toBe("processed");
    expect(s.applyTopup).toHaveBeenCalledWith(paid);
    expect(s.apply).not.toHaveBeenCalled();
  });
});
