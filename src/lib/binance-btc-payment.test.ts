import { beforeEach, describe, expect, it, vi } from "vitest";

/** Banco fictício em memória: imita binance_payments e a idempotência das rotinas do banco (tentativa confirmada uma única vez). */
type Pay = {
  id: string;
  merchant_trade_no: string;
  kind: string;
  order_id: string | null;
  topup_id: string | null;
  usdt_amount: number;
  brl_cents: number;
  status: string;
  created_at: string;
  failure_reason?: string;
  provider_status?: string;
};
const state = {
  pays: [] as Pay[],
  attempt: "pending",
  order: "awaiting_payment",
  deliveries: 0,
  topup: "pending",
  walletCredits: 0,
  beforeRpc: null as null | (() => void),
};

vi.mock("@/integrations/supabase/client.server", () => {
  const table = () => {
    let filters: Array<(p: Pay) => boolean> = [];
    let patch: Partial<Pay> | null = null;
    const q: any = {
      // eslint-disable-line @typescript-eslint/no-explicit-any
      select: () => q,
      update: (v: Partial<Pay>) => {
        patch = v;
        return q;
      },
      eq: (k: keyof Pay, v: unknown) => {
        filters.push((p) => p[k] === v);
        return q;
      },
      in: (k: keyof Pay, v: unknown[]) => {
        filters.push((p) => v.includes(p[k]));
        return q;
      },
      maybeSingle: async () => ({
        data: state.pays.find((p) => filters.every((f) => f(p))) ?? null,
      }),
      then: (r: (v: unknown) => void, _rej?: unknown) => {
        if (patch)
          for (const p of state.pays) if (filters.every((f) => f(p))) Object.assign(p, patch);
        filters = [];
        patch = null;
        r({ error: null });
      },
    };
    return q;
  };
  return {
    supabaseAdmin: {
      from: () => table(),
      rpc: async (name: string, args: Record<string, unknown>) => {
        state.beforeRpc?.();
        if (name === "pix_confirm_order_service") {
          if (state.attempt === "confirmed") return { data: "already_confirmed", error: null };
          if (Number(args["_received_cents"]) < 5000)
            return { data: "amount_mismatch", error: null };
          state.attempt = "confirmed";
          if (state.order !== "awaiting_payment")
            return { data: "order_not_awaiting", error: null };
          state.order = "delivered";
          state.deliveries += 1;
          return { data: "delivered", error: null };
        }
        if (name === "confirm_wallet_topup_service") {
          if (state.topup !== "pending") return { data: false, error: null };
          state.topup = "awaiting_review";
          state.walletCredits += 0; // recarga vai para análise; nunca credita direto
          return { data: true, error: null };
        }
        if (name === "pix_cancel_order_service") {
          state.order = "cancelled";
          return { data: "cancelled", error: null };
        }
        return { data: null, error: { message: "rpc desconhecida" } };
      },
    },
  };
});

await import("@/integrations/supabase/client.server"); // carrega o banco fictício antes das chamadas em paralelo
const { applyBinanceCharge } = await import("./binance.server");

/** Resposta fictícia da consulta à Binance (nenhuma chamada real: fetch é substituído). */
let binanceReply: Record<string, unknown> = {
  status: "PAID",
  currency: "USDT",
  orderAmount: "10.00",
};
let binanceCalls = 0;

const ORDER = "FO" + "a".repeat(30);
const TOPUP = "FW" + "b".repeat(30);

beforeEach(() => {
  process.env["BINANCE_PAY_API_KEY"] = "CHAVE_FICTICIA";
  process.env["BINANCE_PAY_SECRET_KEY"] = "SEGREDO_FICTICIO";
  binanceCalls = 0;
  binanceReply = { status: "PAID", currency: "USDT", orderAmount: "10.00" };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      expect(String(url)).toContain("/order/query"); // nunca cria cobrança
      binanceCalls += 1;
      return new Response(
        JSON.stringify({ status: "SUCCESS", data: { merchantTradeNo: "x", ...binanceReply } }),
      );
    }),
  );
  Object.assign(state, {
    attempt: "pending",
    order: "awaiting_payment",
    deliveries: 0,
    topup: "pending",
    walletCredits: 0,
    beforeRpc: null,
  });
  state.pays = [
    {
      id: "p1",
      merchant_trade_no: ORDER,
      kind: "order",
      order_id: "o1",
      topup_id: null,
      usdt_amount: 10,
      brl_cents: 5000,
      status: "pending",
      created_at: new Date().toISOString(),
    },
    {
      id: "p2",
      merchant_trade_no: TOPUP,
      kind: "wallet_topup",
      order_id: null,
      topup_id: "t1",
      usdt_amount: 10,
      brl_cents: 5000,
      status: "pending",
      created_at: new Date().toISOString(),
    },
  ];
});
const pay = (no: string) => state.pays.find((p) => p.merchant_trade_no === no)!;

/** Detalhes fictícios de pagamento: cliente pagou com BTC uma cobrança de 10.00 USDT (Query Order v2 → paymentInfo). */
const btc = (amount = "0.00015", currency = "BTC") => ({
  payerId: "PAGADOR_FICTICIO",
  payMethod: "funding",
  paymentInstructions: [{ currency, amount, price: "66666.67" }],
});

describe("Binance: cobrança em USDT paga com BTC", () => {
  it("BTC com cobrança USDT e valor exato: entrega uma vez; repetição não duplica", async () => {
    binanceReply = { status: "PAID", currency: "USDT", orderAmount: "10.00", paymentInfo: btc() };
    expect(await applyBinanceCharge(ORDER)).toBe("delivered");
    expect(await applyBinanceCharge(ORDER)).toBe("paid");
    expect(state.deliveries).toBe(1);
    expect(binanceCalls).toBe(1);
  });
  it("detalhes do pagamento não autorizam: moeda da cobrança BTC vai para revisão", async () => {
    binanceReply = { status: "PAID", currency: "BTC", orderAmount: "10.00", paymentInfo: btc() };
    expect(await applyBinanceCharge(ORDER)).toBe("review");
    expect(state.deliveries).toBe(0);
  });
  it("valor da cobrança divergente com BTC aparentemente suficiente: revisão", async () => {
    binanceReply = {
      status: "PAID",
      currency: "USDT",
      orderAmount: "9.99",
      paymentInfo: btc("0.5"),
    };
    expect(await applyBinanceCharge(ORDER)).toBe("review");
    expect(state.deliveries).toBe(0);
  });
  it("detalhes falsos de pagamento com status não pago: nada liberado", async () => {
    binanceReply = {
      status: "INITIAL",
      currency: "USDT",
      orderAmount: "10.00",
      paymentInfo: {
        ...btc(),
        paymentInstructions: [{ currency: "BTC", amount: "1", price: "1", status: "PAID" }],
      },
    };
    expect(await applyBinanceCharge(ORDER)).toBe("pending");
    expect(state.deliveries).toBe(0);
    expect(pay(ORDER).status).toBe("pending");
  });
  it("detalhes ausentes ou estranhos não mudam a decisão (só cobrança decide)", async () => {
    binanceReply = {
      status: "PAID",
      currency: "USDT",
      orderAmount: "10.00",
      paymentInfo: { paymentInstructions: [{ currency: "XYZ", amount: "-1", price: "0" }] },
    };
    expect(await applyBinanceCharge(ORDER)).toBe("delivered");
    expect(state.deliveries).toBe(1);
  });
  it("valor em reais abaixo do registrado: não marca como pago mesmo com BTC", async () => {
    pay(ORDER).brl_cents = 4000;
    binanceReply = { status: "PAID", currency: "USDT", orderAmount: "10.00", paymentInfo: btc() };
    expect(await applyBinanceCharge(ORDER)).toBe("amount_mismatch");
    expect(state.deliveries).toBe(0);
    expect(pay(ORDER).status).toBe("review");
  });
  it("recarga paga com BTC: só análise manual, nunca crédito direto, uma vez", async () => {
    binanceReply = { status: "PAID", currency: "USDT", orderAmount: "10.00", paymentInfo: btc() };
    expect(await applyBinanceCharge(TOPUP)).toBe("awaiting_review");
    expect(await applyBinanceCharge(TOPUP)).toBe("paid");
    expect(state.topup).toBe("awaiting_review");
    expect(state.walletCredits).toBe(0);
    expect(binanceCalls).toBe(1);
  });
  it("recarga com moeda da cobrança divergente: revisão, sem análise iniciada", async () => {
    binanceReply = { status: "PAID", currency: "BTC", orderAmount: "10.00", paymentInfo: btc() };
    expect(await applyBinanceCharge(TOPUP)).toBe("review");
    expect(state.topup).toBe("pending");
    expect(state.walletCredits).toBe(0);
  });
  it("nenhum campo novo é gravado (só status, provider_status e motivo)", async () => {
    binanceReply = { status: "PAID", currency: "USDT", orderAmount: "10.00", paymentInfo: btc() };
    await applyBinanceCharge(ORDER);
    expect(Object.keys(pay(ORDER)).filter((k) => /payment|btc|instruction|payer/i.test(k))).toEqual(
      [],
    );
  });
});
