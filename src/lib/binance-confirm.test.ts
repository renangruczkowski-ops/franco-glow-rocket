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
let binanceReply: { status: string; currency: string; orderAmount: string } = {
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

describe("Binance: confirmação só pela releitura na Binance", () => {
  it("aviso falso (Binance ainda não pago) não libera nada", async () => {
    binanceReply = { status: "INITIAL", currency: "USDT", orderAmount: "10.00" };
    expect(await applyBinanceCharge(ORDER)).toBe("pending");
    expect(state.order).toBe("awaiting_payment");
    expect(state.deliveries).toBe(0);
    expect(pay(ORDER).status).toBe("pending");
  });
  it("aviso de ordem inexistente é ignorado sem consultar nem liberar", async () => {
    expect(await applyBinanceCharge("FO" + "c".repeat(30))).toBe("unknown");
    expect(binanceCalls).toBe(0);
    expect(state.deliveries).toBe(0);
  });
  it("valor divergente vai para revisão, sem entrega", async () => {
    binanceReply = { status: "PAID", currency: "USDT", orderAmount: "9.99" };
    expect(await applyBinanceCharge(ORDER)).toBe("review");
    expect(state.deliveries).toBe(0);
    expect(pay(ORDER).status).toBe("review");
  });
  it("moeda divergente vai para revisão, sem entrega", async () => {
    binanceReply = { status: "PAID", currency: "BUSD", orderAmount: "10.00" };
    expect(await applyBinanceCharge(ORDER)).toBe("review");
    expect(state.deliveries).toBe(0);
  });
  it("valor em reais abaixo do cobrado: não marca como pago", async () => {
    pay(ORDER).brl_cents = 4000;
    expect(await applyBinanceCharge(ORDER)).toBe("amount_mismatch");
    expect(state.deliveries).toBe(0);
    expect(pay(ORDER).status).toBe("review");
  });
  it("pagamento correto entrega uma vez; aviso repetido não duplica", async () => {
    expect(await applyBinanceCharge(ORDER)).toBe("delivered");
    expect(await applyBinanceCharge(ORDER)).toBe("paid"); // registro já pago: nem consulta de novo
    expect(state.deliveries).toBe(1);
    expect(binanceCalls).toBe(1);
  });
  it("aviso repetido em corrida (leu 'pendente' antes do primeiro terminar): uma entrega, registro segue pago", async () => {
    expect(await applyBinanceCharge(ORDER)).toBe("delivered");
    pay(ORDER).status = "pending"; // segunda execução leu o registro antes da primeira gravar "paid"
    state.beforeRpc = () => {
      pay(ORDER).status = "paid";
    }; // a primeira grava "paid" enquanto a segunda confirma
    expect(await applyBinanceCharge(ORDER)).toBe("already_confirmed");
    expect(state.deliveries).toBe(1);
    expect(pay(ORDER).status).toBe("paid");
  });
  it("recarga: vai para análise uma única vez, nunca credita direto; repetição em corrida não rebaixa para revisão", async () => {
    expect(await applyBinanceCharge(TOPUP)).toBe("awaiting_review");
    pay(TOPUP).status = "pending";
    state.beforeRpc = () => {
      pay(TOPUP).status = "paid";
    };
    expect(await applyBinanceCharge(TOPUP)).toBe("review");
    expect(state.topup).toBe("awaiting_review");
    expect(state.walletCredits).toBe(0);
    expect(pay(TOPUP).status).toBe("paid");
  });
});
