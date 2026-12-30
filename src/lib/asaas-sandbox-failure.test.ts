import { describe, it, expect, vi, beforeEach } from "vitest";

// Teste SIMULADO: falha temporária na comunicação com o Asaas não pode cancelar o pedido
// nem devolver a unidade ao estoque; a próxima rodada recupera.
const rpc = vi.fn();
const created = new Date(Date.now() - 5 * 60_000).toISOString(); // prazo de 3 min já vencido
vi.mock("@/integrations/supabase/client.server", () => {
  const q = (row: unknown) => {
    const b: any = {
      select: () => b,
      eq: () => b,
      maybeSingle: async () => ({ data: row }),
      single: async () => ({ data: row }),
    };
    return b;
  };
  return {
    supabaseAdmin: {
      from: (t: string) =>
        q(
          t === "payment_attempts"
            ? {
                id: "a",
                order_id: "o1",
                amount_cents: 500,
                environment: "sandbox",
                status: "pending",
                created_at: created,
              }
            : { id: "o1", environment: "sandbox", status: "awaiting_payment" },
        ),
      rpc,
    },
  };
});

process.env["ASAAS_SANDBOX_API_KEY"] = "test";
const pending = { id: "pay_1", status: "PENDING", value: 5, externalReference: "order:o1" };
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: "cancelled", error: null });
});

describe("falha temporária do Asaas", () => {
  it("Asaas fora do ar: erro, sem cancelar nem liberar estoque", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNRESET")));
    const { applyAsaasSandboxOrderPayment } = await import("./asaas-sandbox.server");
    await expect(applyAsaasSandboxOrderPayment("pay_1")).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("apagou mas a releitura falhou: tenta de novo depois, sem cancelar", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(ok(pending))
        .mockResolvedValueOnce(ok({ deleted: true }))
        .mockRejectedValueOnce(new Error("timeout")),
    );
    const { applyAsaasSandboxOrderPayment } = await import("./asaas-sandbox.server");
    expect((await applyAsaasSandboxOrderPayment("pay_1")).result).toBe("expire_retry");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("Asaas ainda mostra PENDING após apagar: não cancela", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(ok(pending))
        .mockResolvedValueOnce(new Response("err", { status: 500 }))
        .mockResolvedValueOnce(ok(pending)),
    );
    const { applyAsaasSandboxOrderPayment } = await import("./asaas-sandbox.server");
    expect((await applyAsaasSandboxOrderPayment("pay_1")).result).toBe("expire_retry");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("recuperação: Asaas volta e confirma apagada → cancela uma vez", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(ok(pending))
        .mockResolvedValueOnce(ok({ deleted: true }))
        .mockResolvedValueOnce(ok({ ...pending, deleted: true })),
    );
    const { applyAsaasSandboxOrderPayment } = await import("./asaas-sandbox.server");
    expect((await applyAsaasSandboxOrderPayment("pay_1")).result).toBe("cancelled");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]?.[0]).toBe("pix_cancel_order_service");
  });
});
