import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

/** Painel Admin: testa a conexão com o Asaas (somente leitura, sem cobrança). */
export const asaasStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await admin(context, "integrations:read");
    const { asaas, asaasEnvironment, chargesEnabled, AsaasError } =
      await import("@/lib/asaas.server");
    const environment = asaasEnvironment();
    const base = {
      environment,
      chargesEnabled: chargesEnabled(),
      webhookConfigured: Boolean(process.env["ASAAS_WEBHOOK_TOKEN"]),
    };
    if (!environment)
      return {
        ...base,
        connected: false,
        accountStatus: null,
        accountName: null,
        error: "Chave não configurada.",
      };
    try {
      const acc = await asaas.account();
      return {
        ...base,
        connected: true,
        accountStatus: acc.status,
        accountName: acc.name,
        error: null,
      };
    } catch (e) {
      return {
        ...base,
        connected: false,
        accountStatus: null,
        accountName: null,
        error: e instanceof AsaasError ? e.message : "Falha ao conectar.",
      };
    }
  });

/** Admin: cadastra/atualiza o aviso automático (webhook) do Asaas de PRODUÇÃO apontando para esta loja. */
export const registerAsaasProductionWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ baseUrl: z.string().url() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "integrations:write");
    const { ensureProductionWebhook } = await import("@/lib/asaas-production.server");
    const result = await ensureProductionWebhook(data.baseUrl);
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "asaas.webhook.register",
      entity_type: "integration",
      entity_id: "asaas-production",
      before_data: null,
      after_data: { url: result.url } as never,
      reason: null,
    });
    return result;
  });

/**
 * Cliente (compatibilidade): telas antigas ainda abertas chamam este ponto.
 * O PIX de pedidos passa só pelo Sicoob (sem CPF); o provedor anterior recusava as cobranças.
 */
export const createPixForOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { createOrderCob } = await import("@/lib/sicoob.server");
    const r = await createOrderCob(context as never, data.orderId);
    return { image: null as string | null, copyPaste: r.copyPaste, expiresAt: r.expiresAt };
  });

const walletTopupInput = z.object({
  amountCents: z.number().int().min(500).max(10_000_000),
  idempotencyKey: z.string().uuid(),
});

export const createWalletTopupPix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => walletTopupInput.parse(d))
  .handler(async ({ context, data }) => {
    const { asaas, asaasEnvironment, chargesEnabled, AsaasError } =
      await import("@/lib/asaas.server");
    const sicoob = await import("@/lib/sicoob.server");
    {
      // Primeira recarga só com liberação do atendimento; quem já recarregou segue livre.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { assertWalletTopupAllowed } = await import("@/lib/wallet-topup-access.server");
      await assertWalletTopupAllowed(supabaseAdmin as never, context.userId);
    }
    // Recarga real exige os dados do responsável antes de qualquer cobrança (sandbox continua livre).
    const { assertPurchaseIdentity } = await import("@/lib/identity.server");
    const prodTopup =
      (await sicoob.sicoobCheckoutAllowed(context as never)) || asaasEnvironment() === "production";
    if (prodTopup) await assertPurchaseIdentity(context.userId);
    // Recarga segue o provedor oficial (payments.pix_provider): com Asaas, nunca gera cobrança Sicoob.
    const { pixProvider, walletTopupUsesSicoob } = await import("@/lib/pix-provider.server");
    const provider = await pixProvider();
    const useSicoob = walletTopupUsesSicoob(
      provider,
      await sicoob.sicoobCheckoutAllowed(context as never),
    );
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (useSicoob) {
      // PIX Sicoob de produção: sem CPF; o saldo só entra após confirmação no banco + análise manual.
      const { data: method } = await db
        .from("payment_methods")
        .select("enabled,minimum_cents,maximum_cents")
        .eq("code", "pix")
        .maybeSingle();
      if (!method?.enabled) throw new Error("Depósito por PIX está temporariamente indisponível.");
      if (
        data.amountCents < method.minimum_cents ||
        (method.maximum_cents !== null && data.amountCents > method.maximum_cents)
      )
        throw new Error("O valor informado está fora dos limites permitidos para PIX.");
      const key = `wallet-topup:${context.userId}:${data.idempotencyKey}`;
      let { data: t } = await db
        .from("wallet_topups")
        .select("id,user_id,amount_cents,status,provider,provider_payment_id")
        .eq("idempotency_key", key)
        .maybeSingle();
      if (
        t &&
        (t.user_id !== context.userId ||
          t.amount_cents !== data.amountCents ||
          t.provider !== "sicoob")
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
            provider: "sicoob",
          })
          .select("id,user_id,amount_cents,status,provider,provider_payment_id")
          .single();
        if (ins.error || !ins.data) throw new Error("Não foi possível iniciar a recarga.");
        t = ins.data;
      }
      const txid = sicoob.txidForTopup(t.id);
      try {
        let cob;
        if (t.provider_payment_id) cob = await sicoob.sicoobPix.getCob("production", txid);
        else {
          const up = await db
            .from("wallet_topups")
            .update({ provider_payment_id: `sicoob:${txid}` })
            .eq("id", t.id)
            .is("provider_payment_id", null);
          if (up.error) throw new Error("Não foi possível iniciar a recarga.");
          cob = await sicoob.sicoobPix.createCob("production", {
            txid,
            amountCents: data.amountCents,
            description: "Recarga da Carteira Franco",
          });
        }
        const copyPaste = sicoob.cobCopyPaste(cob);
        if (
          cob.txid !== txid ||
          Math.round(Number(cob.valor?.original ?? 0) * 100) !== data.amountCents ||
          !copyPaste
        )
          throw new Error("Cobrança divergente. Fale com o suporte.");
        const created = cob.calendario?.criacao ? Date.parse(cob.calendario.criacao) : Date.now();
        return {
          topupId: t.id,
          status: "pending" as const,
          image: null,
          copyPaste,
          expiresAt: new Date(created + (cob.calendario?.expiracao ?? 3600) * 1000).toISOString(),
        };
      } catch (e) {
        if (e instanceof sicoob.SicoobError) {
          console.error("sicoob-wallet-topup", e.code, e.status);
          await db
            .from("wallet_topups")
            .update({ status: "failed", failure_reason: `Sicoob ${e.status ?? e.code}` })
            .eq("id", t.id)
            .eq("status", "pending");
          return {
            topupId: t.id,
            status: "unavailable" as const,
            image: null,
            copyPaste: null,
            expiresAt: null,
            message: "Não foi possível gerar o PIX agora. Tente novamente em instantes.",
          };
        }
        throw e;
      }
    }
    // Sem Sicoob liberado, não cai no caminho antigo (exigia CPF e é recusado pelo provedor).
    if (provider === "sicoob") throw new Error("Pagamento por PIX ainda não está liberado.");
    if (!chargesEnabled()) throw new Error("Pagamento por PIX ainda não está liberado.");
    const environment = asaasEnvironment();
    if (!environment) throw new Error("Pagamento por PIX ainda não está configurado.");
    const { data: method } = await db
      .from("payment_methods")
      .select("enabled,gateway_configured,minimum_cents,maximum_cents")
      .eq("code", "pix")
      .maybeSingle();
    if (!method?.enabled || !method.gateway_configured)
      throw new Error("Depósito por PIX está temporariamente indisponível.");
    if (
      data.amountCents < method.minimum_cents ||
      (method.maximum_cents !== null && data.amountCents > method.maximum_cents)
    )
      throw new Error("O valor informado está fora dos limites permitidos para PIX.");

    const key = `wallet-topup:${context.userId}:${data.idempotencyKey}`;
    let { data: topup } = await db
      .from("wallet_topups")
      .select("id,user_id,amount_cents,status,provider_payment_id")
      .eq("idempotency_key", key)
      .maybeSingle();
    if (topup && (topup.user_id !== context.userId || topup.amount_cents !== data.amountCents))
      throw new Error("Esta tentativa de recarga não é válida.");
    if (topup?.status === "confirmed")
      return {
        topupId: topup.id,
        status: "confirmed" as const,
        image: null,
        copyPaste: null,
        expiresAt: null,
      };
    if (topup?.status === "awaiting_review")
      return {
        topupId: topup.id,
        status: "awaiting_review" as const,
        image: null,
        copyPaste: null,
        expiresAt: null,
      };
    if (topup?.status === "rejected") throw new Error("Esta recarga foi recusada pelo suporte.");
    if (topup?.status === "failed" || topup?.status === "cancelled")
      throw new Error("Esta tentativa expirou. Inicie uma nova recarga.");
    if (!topup) {
      const inserted = await db
        .from("wallet_topups")
        .insert({
          user_id: context.userId,
          amount_cents: data.amountCents,
          idempotency_key: key,
          environment,
        })
        .select("id,user_id,amount_cents,status,provider_payment_id")
        .single();
      if (inserted.error || !inserted.data) throw new Error("Não foi possível iniciar a recarga.");
      topup = inserted.data;
    }

    try {
      let paymentId = topup.provider_payment_id;
      if (!paymentId) {
        const externalReference = `wallet-topup:${topup.id}`;
        const existingPayment = await asaas.findPaymentByExternalReference(externalReference);
        if (existingPayment) paymentId = existingPayment.id;
        else {
          const { data: profile } = await db
            .from("profiles")
            .select("display_name,username,cpf")
            .eq("user_id", context.userId)
            .maybeSingle();
          const p = profile as {
            display_name?: string | null;
            username?: string | null;
            cpf?: string | null;
          } | null;
          const cpf = (p?.cpf ?? "").replace(/\D/g, "");
          const customerName = p?.display_name?.trim() || p?.username?.trim();
          if (!customerName || cpf.length < 11)
            throw new Error("Complete seu nome e CPF no perfil para depositar por PIX.");
          const customer = await asaas.findOrCreateCustomer({
            name: customerName,
            cpfCnpj: cpf,
            email: (context.claims as { email?: string }).email ?? null,
            externalReference: context.userId,
          });
          const due = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
          const payment = await asaas.createPayment({
            customer,
            billingType: "PIX",
            valueCents: data.amountCents,
            dueDate: due,
            description: "Recarga da Carteira Franco",
            externalReference,
          });
          paymentId = payment.id;
        }
        const updated = await db
          .from("wallet_topups")
          .update({ provider_payment_id: paymentId })
          .eq("id", topup.id)
          .is("provider_payment_id", null);
        if (updated.error) throw updated.error;
      }
      const qr = await asaas.pixQrCode(paymentId);
      return {
        topupId: topup.id,
        status: "pending" as const,
        image: qr.encodedImage,
        copyPaste: qr.payload,
        expiresAt: qr.expirationDate,
      };
    } catch (e) {
      await db
        .from("wallet_topups")
        .update({
          status: "failed",
          failure_reason:
            e instanceof AsaasError
              ? `Asaas: ${e.status ?? e.code}`
              : "Não foi possível criar a cobrança PIX.",
        })
        .eq("id", topup.id)
        .is("provider_payment_id", null);
      if (e instanceof AsaasError) {
        console.error("asaas-wallet-topup", e.code, e.status);
        const message =
          e.status === 400 &&
          e.message.toLocaleLowerCase("pt-BR").includes("conta precisa estar aprovada")
            ? "O Asaas ainda não liberou o PIX nesta conta. Conclua a aprovação da conta no Asaas e tente novamente."
            : "Não foi possível gerar o PIX agora. Tente novamente em instantes.";
        return {
          topupId: topup.id,
          status: "unavailable" as const,
          image: null,
          copyPaste: null,
          expiresAt: null,
          message,
        };
      }
      throw e;
    }
  });

export const refreshWalletTopup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ topupId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: topup } = await db
      .from("wallet_topups")
      .select("id,user_id,status,provider_payment_id,provider")
      .eq("id", data.topupId)
      .maybeSingle();
    if (!topup || topup.user_id !== context.userId) throw new Error("Recarga não encontrada.");
    if (topup.status === "confirmed") return { status: "confirmed" as const };
    if (topup.status === "awaiting_review") return { status: "awaiting_review" as const };
    if (!topup.provider_payment_id) return { status: topup.status };
    if (topup.provider_payment_id.startsWith("sicoob:")) {
      const { applySicoobTopup } = await import("@/lib/sicoob.server");
      const r = await applySicoobTopup(topup.provider_payment_id.slice(7));
      return { status: r.matched ? String(r.result) : topup.status };
    }
    const { asaas, applyAsaasPayment } = await import("@/lib/asaas.server");
    const payment = await asaas.getPayment(topup.provider_payment_id);
    await applyAsaasPayment(payment);
    return { status: payment.status };
  });

/** Confere no Asaas o status do PIX do pedido (para quando o aviso automático ainda não chegou). */
export const refreshOrderPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { data: order } = await context.supabase
      .from("orders")
      .select("id,user_id")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order || order.user_id !== context.userId) throw new Error("Pedido não encontrado.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: sicoobAttempt } = await db
      .from("payment_attempts")
      .select("external_reference")
      .eq("order_id", order.id)
      .like("external_reference", "sicoob:%")
      .limit(1)
      .maybeSingle();
    if (sicoobAttempt?.external_reference) {
      const { applySicoobCob } = await import("@/lib/sicoob.server");
      try {
        await applySicoobCob(sicoobAttempt.external_reference.slice(7));
      } catch (e) {
        console.error("sicoob-refresh", e instanceof Error ? e.message.slice(0, 80) : "erro");
      }
      const { data: after } = await db.from("orders").select("status").eq("id", order.id).single();
      const paid = ["paid", "delivered", "completed", "awaiting_delivery", "processing"].includes(
        String(after?.status),
      );
      return { status: paid ? "RECEIVED" : String(after?.status ?? "PENDING") };
    }
    const { data: prd } = await db
      .from("payment_attempts")
      .select("external_reference")
      .eq("order_id", order.id)
      .like("external_reference", "asaas-prd:%")
      .limit(1)
      .maybeSingle();
    if (prd?.external_reference) {
      const { applyAsaasProductionOrder, ASAAS_PROD_PREFIX } =
        await import("@/lib/asaas-production.server");
      try {
        await applyAsaasProductionOrder(prd.external_reference.slice(ASAAS_PROD_PREFIX.length));
      } catch (e) {
        console.error("asaas-refresh", e instanceof Error ? e.message.slice(0, 80) : "erro");
      }
      const { data: after } = await db.from("orders").select("status").eq("id", order.id).single();
      const paid = ["paid", "delivered", "completed", "awaiting_delivery", "processing"].includes(
        String(after?.status),
      );
      return { status: paid ? "RECEIVED" : String(after?.status ?? "PENDING") };
    }
    const { data: attempt } = await db
      .from("payment_attempts")
      .select("external_reference")
      .eq("order_id", order.id)
      .like("external_reference", "asaas:%")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!attempt?.external_reference) return { status: "none" as string };
    const { asaas, applyAsaasPayment } = await import("@/lib/asaas.server");
    const payment = await asaas.getPayment(attempt.external_reference.slice(6));
    await applyAsaasPayment(payment);
    return { status: payment.status };
  });
