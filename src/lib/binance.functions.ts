import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { requestIp } from "@/lib/request-ip";
import { checkoutItemsSchema } from "@/lib/quantity-discounts";

const checkoutInput = z.object({
  idempotencyKey: z.string().uuid(),
  items: checkoutItemsSchema,
  couponCode: z.string().trim().max(40).optional(),
});

type Charge = {
  checkout_url: string | null;
  qrcode_link: string | null;
  qr_content: string | null;
  usdt_amount: number | string;
  expires_at: string | null;
  rate_brl_per_usdt: number | string;
};
const view = (c: Charge) => ({
  checkoutUrl: c.checkout_url,
  qrcodeLink: c.qrcode_link,
  qrContent: c.qr_content,
  usdt: Number(c.usdt_amount).toFixed(2),
  rate: Number(c.rate_brl_per_usdt),
  expiresAt: c.expires_at,
});

function friendly(e: unknown) {
  return e instanceof Error ? e.message : "Não foi possível falar com a Binance.";
}

/** Cliente: Binance disponível? e cotação fixa (só para exibir o valor em USDT; o servidor recalcula). */
export const getBinanceInfo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { binanceAvailability } = await import("@/lib/binance.server");
    const a = await binanceAvailability();
    return { ready: a.ready, rate: a.ready ? a.rate : null, minimumCents: a.minimumCents };
  });

/** Cliente: cria o pedido (reserva o estoque) e a cobrança Binance Pay em USDT. Nunca marca pago. */
export const startCheckoutBinance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => checkoutInput.parse(d))
  .handler(async ({ context, data }) => {
    const { createCheckoutOrderCore } = await import("@/lib/checkout.server");
    const { openBinanceCharge } = await import("@/lib/binance.server");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { orderId } = await createCheckoutOrderCore(context as never, data, "binance_pay");
    const { data: order } = await db
      .from("orders")
      .select("id,user_id,status,total_cents,payment_method,order_number")
      .eq("id", orderId)
      .single();
    if (!order || order.user_id !== context.userId) throw new Error("Pedido não encontrado.");
    if (order.payment_method !== "binance_pay")
      throw new Error("Este pedido pertence a outra forma de pagamento.");
    if (order.status !== "awaiting_payment")
      throw new Error("Este pedido não está aguardando pagamento.");
    const ref = `binance:FO${order.id.replace(/-/g, "")}`.slice(0, 8 + 32);
    const { data: att } = await db
      .from("payment_attempts")
      .select("id")
      .eq("order_id", order.id)
      .eq("external_reference", ref)
      .maybeSingle();
    if (!att)
      await db.from("payment_attempts").insert({
        order_id: order.id,
        method: "binance_pay",
        amount_cents: order.total_cents,
        status: "pending",
        external_reference: ref,
        environment: "production",
      });
    try {
      const charge = await openBinanceCharge({
        kind: "order",
        userId: context.userId,
        refId: order.id,
        brlCents: order.total_cents,
        goodsName: `Pedido #${order.order_number ?? ""}`,
      });
      return { orderId: order.id, ...view(charge) };
    } catch (e) {
      console.error("binance-order", e instanceof Error ? e.message.slice(0, 100) : "erro");
      throw new Error(friendly(e));
    }
  });

/** Cliente: recarga da carteira em USDT. O saldo só entra após confirmação na Binance + análise manual. */
export const createWalletTopupBinance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        amountCents: z.number().int().min(500).max(10_000_000),
        idempotencyKey: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { binanceAvailability, openBinanceCharge } = await import("@/lib/binance.server");
    const a = await binanceAvailability();
    if (!a.ready) throw new Error("Recarga com Binance ainda não está liberada.");
    if (
      data.amountCents < a.minimumCents ||
      (a.maximumCents !== null && data.amountCents > a.maximumCents)
    )
      throw new Error("O valor informado está fora dos limites permitidos para Binance.");
    const { assertPurchaseIdentity } = await import("@/lib/identity.server");
    await assertPurchaseIdentity(context.userId);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { assertWalletTopupAllowed } = await import("@/lib/wallet-topup-access.server");
    await assertWalletTopupAllowed(db as never, context.userId);
    const key = `wallet-topup-binance:${context.userId}:${data.idempotencyKey}`;
    let { data: t } = await db
      .from("wallet_topups")
      .select("id,user_id,amount_cents,status,provider")
      .eq("idempotency_key", key)
      .maybeSingle();
    if (
      t &&
      (t.user_id !== context.userId ||
        t.amount_cents !== data.amountCents ||
        t.provider !== "binance")
    )
      throw new Error("Esta tentativa de recarga não é válida.");
    if (t && t.status !== "pending")
      throw new Error("Esta tentativa expirou. Inicie uma nova recarga.");
    if (!t) {
      const ins = await db
        .from("wallet_topups")
        .insert({
          user_id: context.userId,
          amount_cents: data.amountCents,
          idempotency_key: key,
          environment: "production",
          provider: "binance",
        })
        .select("id,user_id,amount_cents,status,provider")
        .single();
      if (ins.error || !ins.data) throw new Error("Não foi possível iniciar a recarga.");
      t = ins.data;
    }
    try {
      const charge = await openBinanceCharge({
        kind: "wallet_topup",
        userId: context.userId,
        refId: t.id,
        brlCents: data.amountCents,
        goodsName: "Recarga Carteira Franco",
      });
      await db
        .from("wallet_topups")
        .update({ provider_payment_id: `binance:FW${t.id.replace(/-/g, "")}`.slice(0, 40) })
        .eq("id", t.id)
        .is("provider_payment_id", null);
      return { topupId: t.id, ...view(charge) };
    } catch (e) {
      console.error("binance-topup", e instanceof Error ? e.message.slice(0, 100) : "erro");
      throw new Error(friendly(e));
    }
  });

/** Cliente: relê a cobrança na Binance (dono conferido no servidor) e devolve a situação. */
export const refreshBinanceCharge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ kind: z.enum(["order", "wallet_topup"]), id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const col = data.kind === "order" ? "order_id" : "topup_id";
    const { data: p } = await db
      .from("binance_payments")
      .select("merchant_trade_no,user_id,status")
      .eq(col, data.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!p || p.user_id !== context.userId) throw new Error("Cobrança não encontrada.");
    const { applyBinanceCharge } = await import("@/lib/binance.server");
    try {
      await applyBinanceCharge(p.merchant_trade_no);
    } catch (e) {
      console.error("binance-refresh", e instanceof Error ? e.message.slice(0, 80) : "erro");
    }
    if (data.kind === "order") {
      const { data: o } = await db.from("orders").select("status").eq("id", data.id).single();
      return { status: o?.status ?? "unknown" };
    }
    const { data: t } = await db.from("wallet_topups").select("status").eq("id", data.id).single();
    return { status: t?.status ?? "unknown" };
  });

/* ---------------- Admin ---------------- */

export const getBinanceAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "finance:read");
    const { binanceAvailability } = await import("@/lib/binance.server");
    const a = await binanceAvailability();
    const { data: rows, error } = await db
      .from("binance_payments")
      .select(
        "id,merchant_trade_no,kind,order_id,topup_id,brl_cents,usdt_amount,rate_brl_per_usdt,status,provider_status,failure_reason,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error("Não foi possível carregar o histórico da Binance.");
    return {
      ...a,
      webhookUrl: "https://francocontingencia.com/api/public/webhooks/binance",
      payments: rows ?? [],
    };
  });

export const saveBinanceSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ rate: z.number().min(1).max(100), enabled: z.boolean() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const { binanceConfigured, BINANCE_RATE_KEY, binanceAvailability } =
      await import("@/lib/binance.server");
    if (data.enabled && !binanceConfigured())
      throw new Error("Conecte as chaves da Binance antes de ligar.");
    const before = await binanceAvailability();
    const rate = Math.round(data.rate * 10_000) / 10_000;
    const s = await db.from("site_settings").upsert(
      {
        key: BINANCE_RATE_KEY,
        value: rate as never,
        label: "Cotação USDT (R$ por 1 USDT) — Binance",
        group_name: "pagamentos",
        is_public: false,
        updated_by: context.userId,
      },
      { onConflict: "key" },
    );
    if (s.error) throw new Error("Não foi possível salvar a cotação.");
    const m = await db
      .from("payment_methods")
      .update({ enabled: data.enabled, gateway_configured: binanceConfigured() })
      .eq("code", "binance_pay");
    if (m.error) throw new Error("Não foi possível atualizar a forma de pagamento.");
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "binance.settings",
      entity_type: "payment_method",
      entity_id: "binance_pay",
      before_data: { rate: before.rate, enabled: before.enabled } as never,
      after_data: { rate, enabled: data.enabled } as never,
      reason: null,
    });
    return { ok: true };
  });

/** Admin: confere se as chaves funcionam (consulta uma ordem inexistente; nenhuma cobrança é criada). */
export const testBinanceConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await admin(context, "integrations:read");
    const { binance, binanceConfigured, BinanceError } = await import("@/lib/binance.server");
    if (!binanceConfigured())
      return { ok: false, message: "Chaves da Binance ainda não cadastradas." };
    try {
      await binance.queryOrder("FRANCOTESTE0000000000000000000000");
      return { ok: true, message: "Conexão OK." };
    } catch (e) {
      // "Ordem não encontrada" prova que a assinatura foi aceita.
      if (
        e instanceof BinanceError &&
        (e.code === "400202" || /not found|não encontrad/i.test(e.message))
      )
        return { ok: true, message: "Conexão OK (chaves aceitas pela Binance)." };
      return { ok: false, message: e instanceof Error ? e.message : "Falha ao conectar." };
    }
  });
