import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Saldo do cliente e formas de pagamento realmente disponíveis para Proxy. */
export const getProxyCheckoutContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { getDb, walletBalance } = await import("@/lib/proxy-checkout.server");
    const db = await getDb();
    const [{ data: prof }, { data: setting }] = await Promise.all([
      db.from("profiles").select("is_qa_account").eq("user_id", context.userId).maybeSingle(),
      db.from("site_settings").select("value").eq("key", "proxy.wallet_checkout").maybeSingle(),
    ]);
    const isQa = Boolean(prof?.is_qa_account);
    const [real, test] = await Promise.all([
      walletBalance(db, context.userId, "production"),
      isQa ? walletBalance(db, context.userId, "sandbox") : Promise.resolve(0),
    ]);
    const { pixProvider, checkoutPixAllowed } = await import("@/lib/pix-provider.server");
    const provider = await pixProvider();
    const { releaseExpiredProxyPix } = await import("@/lib/sicoob.server");
    const { releaseExpiredAsaasProxyPix } = await import("@/lib/asaas-proxy.server");
    // PIX de Proxy vencidos (qualquer provedor): relê no provedor e cancela (ou entrega, se foi pago).
    await Promise.race([
      Promise.all([
        releaseExpiredProxyPix().catch(() => undefined),
        releaseExpiredAsaasProxyPix().catch(() => undefined),
      ]),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    const pixEnabled = await checkoutPixAllowed(context, provider).catch(() => false);
    return {
      balanceCents: real,
      testBalanceCents: test,
      isQa,
      walletEnabled: setting?.value === true,
      pixEnabled,
    };
  });

export const checkProxyCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        code: z.string().trim().min(1).max(40),
        subtotalCents: z.number().int().min(0).max(100_000_000),
      })
      .strict()
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { getDb, evaluateCoupon } = await import("@/lib/proxy-checkout.server");
    return evaluateCoupon(await getDb(), data.code, data.subtotalCents, context.userId);
  });

const PAY_ERRORS: Record<string, string> = {
  INSUFFICIENT_BALANCE: "Saldo insuficiente. Adicione saldo para concluir.",
  REAL_DEBIT_DISABLED: "Pagamento com saldo ainda não está liberado. Fale com o atendimento.",
  INVALID_STATE: "Este pedido não está mais aguardando pagamento.",
  INVALID_AMOUNT: "Valor do pedido inválido.",
  SUBSCRIPTION_NOT_FOUND: "Pedido não encontrado.",
};

/** Paga um pedido de Proxy com o saldo da conta (idempotente) e dispara a entrega automática. */
export const payProxyWithWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ context, data }) => {
    const { getDb, autoFulfill } = await import("@/lib/proxy-checkout.server");
    const db = await getDb();
    // Pedido real exige dados do responsável; pedidos QA (sandbox) seguem como antes.
    const { data: sub } = await (db as any)
      .from("proxy_subscriptions")
      .select("is_qa")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!sub?.is_qa) {
      const { assertPurchaseIdentity } = await import("@/lib/identity.server");
      await assertPurchaseIdentity(context.userId);
    }
    const { withProxyAdmission } = await import("./proxy-admission.server");
    await withProxyAdmission(db, "wallet", data.id, async () => {
      const { error } = await db.rpc(
        "proxy_customer_pay_wallet_service" as never,
        { p_subscription: data.id, p_user: context.userId } as never,
      );
      if (error) {
        const code = Object.keys(PAY_ERRORS).find((k) => error.message.includes(k));
        throw new Error(
          (code ? PAY_ERRORS[code] : undefined) ?? "Não foi possível concluir o pagamento.",
        );
      }
    });
    let delivery: "delivered" | "queued" | "failed" = "queued";
    try {
      delivery = await autoFulfill(db, data.id);
    } catch {
      delivery = "failed";
    }
    return { ok: true, delivery };
  });

/** Gera (ou reaproveita) o PIX real de um pedido de Proxy no provedor oficial (site_settings). Só confirma depois que o provedor confirmar. */
export const payProxyWithPix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ context, data }) => {
    const { assertPurchaseIdentity } = await import("@/lib/identity.server");
    await assertPurchaseIdentity(context.userId);
    const { pixProvider } = await import("@/lib/pix-provider.server");
    if ((await pixProvider()) === "asaas") {
      const { createProxyAsaasPix } = await import("@/lib/asaas-proxy.server");
      return createProxyAsaasPix(context, data.id);
    }
    const { createProxyCob } = await import("@/lib/sicoob.server");
    return createProxyCob(context, data.id);
  });

/** Consulta o PIX de Proxy no banco (nunca confia no navegador) e devolve a situação do pedido. */
export const getProxyPixStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ context, data }) => {
    const { getDb } = await import("@/lib/proxy-checkout.server");
    const db = await getDb();
    const { data: sub } = await db
      .from("proxy_subscriptions")
      .select("id,status")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!sub) throw new Error("Pedido não encontrado.");
    if (sub.status === "awaiting_payment") {
      const { data: f } = await db
        .from("proxy_fulfillments")
        .select("payment_reference")
        .eq("subscription_id", sub.id)
        .maybeSingle();
      const ref = String(f?.payment_reference ?? "");
      try {
        if (ref.startsWith("asaas:")) {
          const { applyAsaasProxyPix } = await import("@/lib/asaas-proxy.server");
          await applyAsaasProxyPix(ref.slice(6));
        } else if (ref.startsWith("sicoob:")) {
          const { applySicoobProxy } = await import("@/lib/sicoob.server");
          await applySicoobProxy(ref.slice(7));
        }
      } catch (e) {
        console.error("proxy-pix-poll", e instanceof Error ? e.message.slice(0, 80) : "erro");
      }
    }
    const { data: after } = await db
      .from("proxy_subscriptions")
      .select("status")
      .eq("id", data.id)
      .maybeSingle();
    const status = String(after?.status ?? sub.status);
    return {
      status,
      paid: !["awaiting_payment", "cancelled"].includes(status),
      cancelled: status === "cancelled",
    };
  });
