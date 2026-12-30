import { describe, expect, it, vi } from "vitest";

/** Aviso rejeitado não pode consultar pagamento nem gravar registros. Tudo fictício. */
const calls = { db: 0, apply: 0 };
let verdict: { ok: boolean; reason?: string } = { ok: false, reason: "bad_signature" };
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => {
      calls.db++;
      return { insert: async () => ({}), update: () => ({ eq: async () => ({}) }) };
    },
  },
}));
vi.mock("@/lib/binance.server", () => ({
  verifyBinanceWebhook: async () => verdict,
  applyBinanceCharge: async () => {
    calls.apply++;
    return "confirmed";
  },
}));

const body = JSON.stringify({
  bizType: "PAY",
  bizIdStr: "1",
  bizStatus: "PAY_SUCCESS",
  data: JSON.stringify({ merchantTradeNo: "FO0123456789abcdef0123456789abcd" }),
});

async function post() {
  const { Route } = await import("@/routes/api/public/webhooks/binance");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handler = (Route.options as any).server.handlers.POST;
  return handler({
    request: new Request("http://x/api/public/webhooks/binance", { method: "POST", body }),
  }) as Promise<Response>;
}

describe("rota de aviso Binance", () => {
  for (const reason of [
    "missing_headers",
    "invalid_headers",
    "timestamp",
    "unknown_cert",
    "bad_signature",
    "cert_fetch_failed",
  ]) {
    it(`rejeitado (${reason}) sem consulta nem gravação`, async () => {
      verdict = { ok: false, reason };
      calls.db = 0;
      calls.apply = 0;
      const res = await post();
      expect(res.status).toBe(reason === "cert_fetch_failed" ? 503 : 401);
      expect(calls).toEqual({ db: 0, apply: 0 });
      expect((await res.json()).returnCode).toBe("FAIL");
    });
  }
  it("assinatura válida segue para a consulta direta", async () => {
    verdict = { ok: true };
    calls.db = 0;
    calls.apply = 0;
    const res = await post();
    expect(res.status).toBe(200);
    expect(calls.apply).toBe(1);
    expect(await res.json()).toEqual({ returnCode: "SUCCESS", returnMessage: null });
  });
  it("reenvio assinado segue para a consulta e responde SUCCESS", async () => {
    verdict = { ok: true, resent: true } as typeof verdict;
    calls.apply = 0;
    const res = await post();
    expect(res.status).toBe(200);
    expect(calls.apply).toBe(1);
  });
});
