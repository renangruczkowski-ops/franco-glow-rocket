import { createHmac, randomBytes } from "crypto";

/**
 * Binance Pay (Merchant API) — somente servidor. Cobranças em USDT para pedidos e recargas da carteira.
 * Nunca confia no aviso automático: toda confirmação relê a ordem na Binance (order/query) e confere valor e moeda.
 * Credenciais: BINANCE_PAY_API_KEY (Certificate-SN) e BINANCE_PAY_SECRET_KEY.
 */
const BASE = "https://bpay.binanceapi.com";
export const BINANCE_RATE_KEY = "payments.binance_usdt_brl";
export const BINANCE_ORDER_MINUTES = 15;

export class BinanceError extends Error {
  constructor(
    message: string,
    public code: string | null = null,
    public status: number | null = null,
  ) {
    super(message);
  }
}

export function binanceConfigured() {
  return Boolean(process.env["BINANCE_PAY_API_KEY"] && process.env["BINANCE_PAY_SECRET_KEY"]);
}

async function call<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const apiKey = process.env["BINANCE_PAY_API_KEY"];
  const secret = process.env["BINANCE_PAY_SECRET_KEY"];
  if (!apiKey || !secret) throw new BinanceError("Binance Pay não configurado.", "not_configured");
  const payload = JSON.stringify(body);
  const timestamp = String(Date.now());
  const nonce = randomBytes(16).toString("hex");
  const signature = createHmac("sha512", secret)
    .update(`${timestamp}\n${nonce}\n${payload}\n`)
    .digest("hex")
    .toUpperCase();
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "BinancePay-Timestamp": timestamp,
      "BinancePay-Nonce": nonce,
      "BinancePay-Certificate-SN": apiKey,
      "BinancePay-Signature": signature,
    },
    body: payload,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as {
    status?: string;
    code?: string;
    errorMessage?: string;
    data?: T;
  } | null;
  if (!res.ok || json?.status !== "SUCCESS" || !json.data)
    throw new BinanceError(
      json?.errorMessage
        ? `Binance: ${json.errorMessage.slice(0, 120)}`
        : "Falha ao falar com a Binance.",
      json?.code ?? null,
      res.status,
    );
  return json.data;
}

export type BinanceCreated = {
  prepayId: string;
  checkoutUrl: string;
  qrcodeLink?: string;
  qrContent?: string;
  expireTime?: number;
  totalFee?: string;
  currency?: string;
};
export type BinanceQuery = {
  merchantTradeNo: string;
  status: string;
  currency: string;
  orderAmount: string;
  transactionId?: string;
};

export const binance = {
  createOrder(input: {
    merchantTradeNo: string;
    usdt: string;
    description: string;
    goodsName: string;
    webhookUrl: string;
    returnUrl: string;
  }) {
    return call<BinanceCreated>("/binancepay/openapi/v3/order", {
      env: { terminalType: "WEB" },
      merchantTradeNo: input.merchantTradeNo,
      orderAmount: Number(input.usdt),
      currency: "USDT",
      description: input.description.slice(0, 256),
      goodsDetails: [
        {
          goodsType: "02",
          goodsCategory: "Z000",
          referenceGoodsId: input.merchantTradeNo,
          goodsName: input.goodsName.slice(0, 256),
        },
      ],
      orderExpireTime: Date.now() + BINANCE_ORDER_MINUTES * 60_000,
      webhookUrl: input.webhookUrl,
      returnUrl: input.returnUrl,
    });
  },
  queryOrder(merchantTradeNo: string) {
    return call<BinanceQuery>("/binancepay/openapi/v2/order/query", { merchantTradeNo });
  },
  closeOrder(merchantTradeNo: string) {
    return call<boolean>("/binancepay/openapi/order/close", { merchantTradeNo });
  },
  /** Query Certificate: chaves públicas usadas para verificar a assinatura dos avisos. */
  queryCertificates() {
    return call<{ certSerial: string; certPublic: string }[]>(
      "/binancepay/openapi/certificates",
      {},
    );
  },
};

let webhookVerifier:
  | ((h: Headers, raw: string) => Promise<import("./binance-webhook-signature").VerifyResult>)
  | null = null;
export async function verifyBinanceWebhook(headers: Headers, raw: string) {
  if (!webhookVerifier) {
    const { createVerifier } = await import("./binance-webhook-signature");
    webhookVerifier = createVerifier(() => binance.queryCertificates());
  }
  return webhookVerifier(headers, raw);
}

/** Cotação fixa definida no Admin (R$ por 1 USDT). Sem cotação → Binance indisponível. */
export async function binanceRate(): Promise<number | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("site_settings")
    .select("value")
    .eq("key", BINANCE_RATE_KEY)
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar a cotação da Binance.");
  const n = Number(data?.value);
  return Number.isFinite(n) && n >= 1 && n <= 100 ? n : null;
}

/** Valor em USDT arredondado PARA CIMA em 2 casas (a loja nunca recebe menos que o preço em reais). */
export function usdtFor(brlCents: number, rate: number) {
  return (Math.ceil((brlCents / 100 / rate) * 100) / 100).toFixed(2);
}

export async function binanceAvailability() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: method, error } = await supabaseAdmin
    .from("payment_methods")
    .select("enabled,minimum_cents,maximum_cents")
    .eq("code", "binance_pay")
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar a configuração da Binance.");
  const rate = await binanceRate();
  const configured = binanceConfigured();
  return {
    configured,
    enabled: Boolean(method?.enabled),
    rate,
    minimumCents: method?.minimum_cents ?? 500,
    maximumCents: method?.maximum_cents ?? null,
    ready: configured && Boolean(method?.enabled) && rate !== null,
  };
}

function siteBase() {
  return process.env["PUBLIC_SITE_URL"] || "https://francocontingencia.com";
}

/** Cria (ou reaproveita) a cobrança Binance de um registro já existente. Criar NUNCA marca como pago. */
export async function openBinanceCharge(input: {
  kind: "order" | "wallet_topup";
  userId: string;
  refId: string;
  brlCents: number;
  goodsName: string;
}) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const avail = await binanceAvailability();
  if (!avail.ready || !avail.rate)
    throw new BinanceError("Pagamento com Binance ainda não está liberado.", "unavailable");
  const merchantTradeNo =
    `${input.kind === "order" ? "FO" : "FW"}${input.refId.replace(/-/g, "")}`.slice(0, 32);
  const { data: prior } = await db
    .from("binance_payments")
    .select("*")
    .eq("merchant_trade_no", merchantTradeNo)
    .maybeSingle();
  if (prior) {
    if (prior.user_id !== input.userId || Number(prior.brl_cents) !== input.brlCents)
      throw new BinanceError("Cobrança divergente.", "mismatch");
    if (prior.status === "pending" && prior.checkout_url) return prior;
    if (prior.status !== "creating")
      throw new BinanceError("Esta cobrança não está mais aberta. Inicie uma nova.", "closed");
  }
  const usdt = usdtFor(input.brlCents, avail.rate);
  if (!prior) {
    const ins = await db.from("binance_payments").insert({
      merchant_trade_no: merchantTradeNo,
      kind: input.kind,
      user_id: input.userId,
      order_id: input.kind === "order" ? input.refId : null,
      topup_id: input.kind === "wallet_topup" ? input.refId : null,
      brl_cents: input.brlCents,
      usdt_amount: Number(usdt),
      rate_brl_per_usdt: avail.rate,
      status: "creating",
    });
    if (ins.error) throw new BinanceError("Não foi possível iniciar a cobrança.", "insert");
  }
  const amount = prior ? Number(prior.usdt_amount).toFixed(2) : usdt;
  const base = siteBase();
  try {
    const r = await binance.createOrder({
      merchantTradeNo,
      usdt: amount,
      description:
        input.kind === "order" ? "Pedido Franco Contingência" : "Recarga Carteira Franco",
      goodsName: input.goodsName,
      webhookUrl: `${base}/api/public/webhooks/binance`,
      returnUrl:
        input.kind === "order" ? `${base}/dashboard/pedidos` : `${base}/dashboard/carteira`,
    });
    if (r.currency && r.currency !== "USDT")
      throw new BinanceError("Moeda divergente.", "currency");
    const up = await db
      .from("binance_payments")
      .update({
        status: "pending",
        prepay_id: r.prepayId,
        checkout_url: r.checkoutUrl,
        qrcode_link: r.qrcodeLink ?? null,
        qr_content: r.qrContent ?? null,
        expires_at: new Date(
          r.expireTime ?? Date.now() + BINANCE_ORDER_MINUTES * 60_000,
        ).toISOString(),
      })
      .eq("merchant_trade_no", merchantTradeNo)
      .select("*")
      .single();
    if (up.error || !up.data)
      throw new BinanceError("Não foi possível registrar a cobrança.", "update");
    return up.data;
  } catch (e) {
    // Resultado incerto: deixa "creating" para a releitura decidir; erro claro da Binance → falha.
    if (e instanceof BinanceError && e.status && e.status < 500 && e.code !== "update")
      await db
        .from("binance_payments")
        .update({ status: "failed", failure_reason: e.message.slice(0, 200) })
        .eq("merchant_trade_no", merchantTradeNo)
        .eq("status", "creating");
    throw e;
  }
}

/** Resultados de pix_confirm_order_service que significam pagamento efetivamente confirmado. */
export function orderConfirmedOk(result: unknown) {
  return result === "paid" || result === "delivered" || result === "already_confirmed";
}

/**
 * Relê a ordem na Binance e aplica o resultado de forma idempotente.
 * Pedido → pix_confirm_order_service (entrega digital única) / pix_cancel_order_service (estoque volta).
 * Recarga → confirm_wallet_topup_service (vai para análise manual, nunca credita direto).
 */
export async function applyBinanceCharge(merchantTradeNo: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: p } = await db
    .from("binance_payments")
    .select("*")
    .eq("merchant_trade_no", merchantTradeNo)
    .maybeSingle();
  if (!p) return "unknown";
  if (["paid", "expired", "cancelled", "failed", "review"].includes(p.status)) return p.status;
  let q: BinanceQuery;
  try {
    q = await binance.queryOrder(merchantTradeNo);
  } catch (e) {
    // Ordem nunca criada na Binance (falha antes da criação) e já vencida → encerra sem cobrar.
    if (p.status === "creating" && Date.now() - Date.parse(p.created_at) > 20 * 60_000) {
      await closeLocal(p, "expired", "Cobrança não criada na Binance.");
      return "expired";
    }
    throw e;
  }
  const ref = `binance:${merchantTradeNo}`;
  await db.from("binance_payments").update({ provider_status: q.status }).eq("id", p.id);
  if (q.status === "PAID") {
    const ok =
      q.currency === "USDT" &&
      Number(q.orderAmount).toFixed(2) === Number(p.usdt_amount).toFixed(2);
    if (!ok) {
      await db
        .from("binance_payments")
        .update({ status: "review", failure_reason: "Valor ou moeda divergente — revisão manual." })
        .eq("id", p.id);
      return "review";
    }
    if (p.kind === "order" && p.order_id) {
      const r = await db.rpc("pix_confirm_order_service", {
        _order_id: p.order_id,
        _reference: ref,
        _received_cents: Number(p.brl_cents),
        _provider_status: `Binance ${q.status}`,
      });
      if (r.error) throw new BinanceError("Falha ao confirmar o pedido.", "confirm");
      // Só resultados de confirmação real marcam "paid"; qualquer outro (valor menor, pedido fora de espera…) vai para revisão.
      await db
        .from("binance_payments")
        .update(
          orderConfirmedOk(r.data)
            ? { status: "paid" }
            : {
                status: "review",
                failure_reason: `Confirmação não concluída (${String(r.data).slice(0, 40)}) — revisão manual.`,
              },
        )
        .eq("id", p.id)
        .in("status", ["pending", "creating"]);
      if (orderConfirmedOk(r.data))
        await import("./clonezin.server")
          .then((cz) => cz.fulfillSupplierOrder(db as never, p.order_id!))
          .catch(() => null);
      return String(r.data);
    }
    if (p.kind === "wallet_topup" && p.topup_id) {
      const r = await db.rpc("confirm_wallet_topup_service", {
        _topup_id: p.topup_id,
        _received_cents: Number(p.brl_cents),
        _provider_status: `Binance ${q.status}`,
      });
      // Aviso repetido em paralelo: a recarga já confirmada devolve false; não rebaixa um registro já "paid".
      if (r.error || r.data !== true) {
        await db
          .from("binance_payments")
          .update({
            status: "review",
            failure_reason: "Recarga não pôde ser confirmada — revisão manual.",
          })
          .eq("id", p.id)
          .in("status", ["pending", "creating"]);
        return "review";
      }
      await db
        .from("binance_payments")
        .update({ status: "paid" })
        .eq("id", p.id)
        .in("status", ["pending", "creating"]);
      return "awaiting_review";
    }
    return "review";
  }
  if (["EXPIRED", "CANCELED", "ERROR"].includes(q.status)) {
    await closeLocal(p, q.status === "CANCELED" ? "cancelled" : "expired", `Binance ${q.status}`);
    return "expired";
  }
  return "pending";
}

async function closeLocal(
  p: {
    id: string;
    kind: string;
    order_id: string | null;
    topup_id: string | null;
    merchant_trade_no: string;
  },
  status: "expired" | "cancelled",
  reason: string,
) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  if (p.kind === "order" && p.order_id)
    await db.rpc("pix_cancel_order_service", {
      _order_id: p.order_id,
      _reference: `binance:${p.merchant_trade_no}`,
      _reason: reason,
    });
  if (p.kind === "wallet_topup" && p.topup_id)
    await db
      .from("wallet_topups")
      .update({ status: "cancelled", failure_reason: reason })
      .eq("id", p.topup_id)
      .eq("status", "pending");
  await db.from("binance_payments").update({ status, failure_reason: reason }).eq("id", p.id);
}

/** Rotina: relê cobranças Binance abertas e vencidas (estoque volta, recarga encerra). Limite pequeno por execução. */
export async function expireBinanceCharges(limit = 5) {
  if (!binanceConfigured()) return;
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - (BINANCE_ORDER_MINUTES * 60 + 30) * 1000).toISOString();
  const { data } = await db
    .from("binance_payments")
    .select("merchant_trade_no")
    .in("status", ["pending", "creating"])
    .lt("created_at", cutoff)
    .order("created_at")
    .limit(limit);
  await Promise.all(
    (data ?? []).map(async (r) => {
      try {
        await applyBinanceCharge(r.merchant_trade_no);
      } catch (e) {
        console.error("binance-expire", e instanceof Error ? e.message.slice(0, 80) : "erro");
      }
    }),
  );
}
