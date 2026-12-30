// Testes isolados do PIX de Proxy via Asaas: dados fictícios, sem rede nem banco real.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  fulfillment: null as Record<string, unknown> | null,
  rpc: vi.fn(),
  updates: [] as Array<Record<string, unknown>>,
  autoFulfill: vi.fn(),
  getPayment: vi.fn(),
  deletePayment: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => {
      const b: Record<string, unknown> = {
        select: () => b,
        eq: () => b,
        is: () => b,
        like: () => b,
        lt: () => b,
        limit: () => b,
        maybeSingle: async () => ({ data: state.fulfillment }),
        update: (values: Record<string, unknown>) => {
          state.updates.push(values);
          return b;
        },
        then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
      };
      return b;
    },
    rpc: state.rpc,
  },
}));
vi.mock("@/lib/asaas-production.server", () => ({
  asaasProd: { getPayment: state.getPayment, deletePayment: state.deletePayment },
  asaasProductionStatus: () => ({
    configured: true,
    chargesEnabled: true,
    environmentDeclared: true,
    productionKey: true,
    webhookToken: true,
  }),
}));
vi.mock("@/lib/proxy-checkout.server", () => ({ autoFulfill: state.autoFulfill }));

import { applyAsaasProxyPix, proxyAsaasReference } from "./asaas-proxy.server";

const start = Date.parse("2026-10-20T22:40:00Z");
const SUB = "7f329137-d39e-48d2-976a-fe8537c0159a";
const paidPayment = {
  id: "pay_ficticio_1",
  status: "RECEIVED",
  value: 139,
  externalReference: `proxy:${SUB}`,
};

beforeEach(() => {
  state.fulfillment = {
    id: "f1",
    subscription_id: SUB,
    state: "awaiting_payment",
    amount_cents: 13900,
    created_at: new Date(start).toISOString(),
  };
  state.rpc.mockReset().mockResolvedValue({ data: "confirmed", error: null });
  state.updates = [];
  state.autoFulfill.mockReset().mockResolvedValue("delivered");
  state.getPayment.mockReset().mockResolvedValue(paidPayment);
  state.deletePayment.mockReset().mockResolvedValue({ deleted: true });
});

describe("PIX de Proxy via Asaas (isolado)", () => {
  it("monta a referência no formato asaas:<id>", () => {
    expect(proxyAsaasReference("pay_ficticio_1")).toBe("asaas:pay_ficticio_1");
  });

  it("pagamento desconhecido não consulta o provedor nem confirma", async () => {
    state.fulfillment = null;
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 1000);
    expect(r.matched).toBe(false);
    expect(state.getPayment).not.toHaveBeenCalled();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("pagamento exato confirmado: confirma no banco e dispara a entrega uma vez", async () => {
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 1000);
    expect(r).toEqual({ matched: true, result: "confirmed" });
    expect(state.rpc.mock.calls.map((c) => c[0])).toEqual(["proxy_pix_confirm_service"]);
    expect(state.rpc.mock.calls[0]?.[1]).toMatchObject({
      p_subscription: SUB,
      p_reference: "asaas:pay_ficticio_1",
      p_received_cents: 13900,
    });
    expect(state.autoFulfill).toHaveBeenCalledTimes(1);
  });

  it("aviso repetido (já processado) não confirma nem entrega de novo", async () => {
    state.fulfillment = { ...state.fulfillment, state: "payment_confirmed" };
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 1000);
    expect(r.result).toBe("already_processed");
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.autoFulfill).not.toHaveBeenCalled();
  });

  it("valor divergente nunca confirma: marca revisão manual", async () => {
    state.getPayment.mockResolvedValue({ ...paidPayment, value: 130 });
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 1000);
    expect(r.result).toBe("amount_mismatch");
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.autoFulfill).not.toHaveBeenCalled();
    expect(state.updates.some((u) => String(u["last_error"] ?? "").includes("divergente"))).toBe(
      true,
    );
  });

  it("referência de outro pedido nunca confirma", async () => {
    state.getPayment.mockResolvedValue({ ...paidPayment, externalReference: "proxy:outro-pedido" });
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 1000);
    expect(r.result).toBe("reference_mismatch");
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("cobrança vencida/removida cancela o pedido pelo serviço do banco", async () => {
    state.getPayment.mockResolvedValue({ ...paidPayment, status: "OVERDUE" });
    state.rpc.mockResolvedValue({ data: "cancelled", error: null });
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 1000);
    expect(r.result).toBe("cancelled");
    expect(state.rpc.mock.calls.map((c) => c[0])).toEqual(["proxy_pix_cancel_service"]);
    expect(state.autoFulfill).not.toHaveBeenCalled();
  });

  it("PIX pendente após o prazo: apaga no Asaas e relê; se ainda pendente, tenta de novo depois sem cancelar", async () => {
    state.getPayment.mockResolvedValue({ ...paidPayment, status: "PENDING" });
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 200_000);
    expect(r.result).toBe("expire_retry");
    expect(state.deletePayment).toHaveBeenCalledTimes(1);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("PIX pendente após o prazo que foi pago: confirma e entrega (não perde pedido pago)", async () => {
    state.getPayment
      .mockResolvedValueOnce({ ...paidPayment, status: "PENDING" })
      .mockResolvedValueOnce(paidPayment);
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 200_000);
    expect(r.result).toBe("confirmed");
    expect(state.rpc.mock.calls.map((c) => c[0])).toEqual(["proxy_pix_confirm_service"]);
  });

  it("falha da entrega automática não desfaz a confirmação do pagamento", async () => {
    state.autoFulfill.mockRejectedValue(new Error("fornecedor indisponível"));
    const r = await applyAsaasProxyPix("pay_ficticio_1", start + 1000);
    expect(r.result).toBe("confirmed");
    expect(state.rpc.mock.calls.map((c) => c[0])).toEqual(["proxy_pix_confirm_service"]);
  });
});
