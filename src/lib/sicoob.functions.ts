import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkoutItemsSchema } from "@/lib/quantity-discounts";
import { admin } from "@/lib/admin-command.functions";

function friendly(e: unknown, SicoobError: new (...a: never[]) => Error) {
  if (e instanceof SicoobError) {
    const s = e as unknown as { message: string; status?: number; detail?: string };
    return `${s.message}${s.detail ? ` (${s.detail})` : ""}`;
  }
  return e instanceof Error ? e.message : "Falha inesperada.";
}

const checkoutInput = z.object({
  idempotencyKey: z.string().uuid(),
  items: checkoutItemsSchema,
  couponCode: z.string().trim().max(40).optional(),
});

/** Cliente: cria o pedido e a cobrança PIX real numa única chamada (um ida-e-volta a menos). Nunca marca pago. */
export const startCheckoutPix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => checkoutInput.parse(d))
  .handler(async ({ context, data }) => {
    const t0 = Date.now();
    const { createCheckoutOrderCore } = await import("@/lib/checkout.server");
    const { createOrderCob } = await import("@/lib/sicoob.server");
    const { orderId } = await createCheckoutOrderCore(context as never, data);
    const t1 = Date.now();
    const cob = await createOrderCob(context as never, orderId);
    console.log("sicoob-timing startCheckoutPix order ms", t1 - t0, "cob ms", Date.now() - t1);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    await db.from("order_events").insert({
      order_id: orderId,
      event_type: "pix_timing",
      description: `Servidor: pedido+reserva ${t1 - t0} ms; cobrança ${Date.now() - t1} ms; total ${Date.now() - t0} ms.`,
    });
    return { orderId, ...cob };
  });

/**
 * Cliente: situação do pedido para a tela do PIX. Lê o banco (dono conferido no servidor).
 * Com probe=true, também relê a cobrança no Sicoob (idempotente) — reserva caso o aviso automático atrase.
 */
export const getOrderPaymentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ orderId: z.string().uuid(), probe: z.boolean().default(false) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: order } = await db
      .from("orders")
      .select("id,user_id,status")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order || order.user_id !== context.userId) throw new Error("Pedido não encontrado.");
    if (data.probe && order.status === "awaiting_payment") {
      const { orderPixProvider } = await import("@/lib/pix-provider.server");
      if ((await orderPixProvider(order.id)) === "asaas") {
        const { data: att } = await db
          .from("payment_attempts")
          .select("external_reference")
          .eq("order_id", order.id)
          .like("external_reference", "asaas-prd:%")
          .maybeSingle();
        const { applyAsaasProductionOrder, ASAAS_PROD_PREFIX } =
          await import("@/lib/asaas-production.server");
        if (att)
          try {
            await applyAsaasProductionOrder(
              String(att.external_reference).slice(ASAAS_PROD_PREFIX.length),
            );
          } catch (e) {
            console.error("asaas-probe", e instanceof Error ? e.message.slice(0, 80) : "erro");
          }
      } else {
        const { applySicoobCob, txidForOrder } = await import("@/lib/sicoob.server");
        try {
          await applySicoobCob(txidForOrder(order.id), "auto");
        } catch (e) {
          console.error("sicoob-probe", e instanceof Error ? e.message.slice(0, 80) : "erro");
        }
      }
      const { data: after } = await db.from("orders").select("status").eq("id", order.id).single();
      return { orderStatus: after?.status ?? order.status };
    }
    return { orderStatus: order.status };
  });

/** Admin: situação da integração (sem expor credenciais). */
export const sicoobStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await admin(context, "integrations:read");
    const { sicoobConfigStatus, sicoobCheckoutMode } = await import("@/lib/sicoob.server");
    return { ...sicoobConfigStatus(), checkoutMode: await sicoobCheckoutMode() };
  });

/** Admin: cria pedido de teste (só produto [TESTE], ambiente de teste) e a cobrança PIX no Sicoob. */
export const startSicoobTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ productId: z.number().int().positive(), idempotencyKey: z.string().uuid() })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:write");
    const { sicoobPix, txidForOrder, cobCopyPaste, SicoobError } =
      await import("@/lib/sicoob.server");
    const { data: orderId, error } = await db.rpc("pix_create_test_order_service", {
      _actor: context.userId,
      _target: context.userId,
      _product_id: data.productId,
      _idempotency_key: `sicoob-test:${data.idempotencyKey}`,
      _provider: "sicoob",
    });
    if (error) throw new Error(error.message);
    const { data: order } = await db
      .from("orders")
      .select("id,order_number,total_cents")
      .eq("id", String(orderId))
      .single();
    if (!order) throw new Error("Pedido não encontrado.");
    const txid = txidForOrder(order.id);
    const reference = `sicoob:${txid}`;
    try {
      const { data: existing } = await db
        .from("payment_attempts")
        .select("id")
        .eq("external_reference", reference)
        .maybeSingle();
      const cob = existing
        ? await sicoobPix.getCob("sandbox", txid)
        : await sicoobPix.createCob("sandbox", {
            txid,
            amountCents: order.total_cents,
            description: `Pedido #${order.order_number} - Franco (teste)`,
          });
      if (!existing)
        await db.from("payment_attempts").insert({
          order_id: order.id,
          method: "pix",
          amount_cents: order.total_cents,
          status: "pending",
          external_reference: reference,
          environment: "sandbox",
        });
      return {
        orderId: order.id,
        orderNumber: order.order_number,
        txid,
        amountCents: order.total_cents,
        status: cob.status,
        copyPaste: cobCopyPaste(cob),
      };
    } catch (e) {
      const msg = friendly(e, SicoobError as never);
      await db.from("order_events").insert({
        order_id: order.id,
        event_type: "payment_error",
        description: `Sicoob: ${msg}`.slice(0, 300),
      });
      throw new Error(msg);
    }
  });

/** Admin: consulta o status no Sicoob e, se pago, confirma → PAGO → baixa → entrega. */
export const checkSicoobTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    // Conferir a cobrança confirma pagamento, baixa o estoque e entrega: precisa de escrita, não só de leitura.
    const db = await admin(context, "orders:write");
    const { applySicoobCob, sicoobPix, txidForOrder, SicoobError } =
      await import("@/lib/sicoob.server");
    const txid = txidForOrder(data.orderId);
    let providerStatus: string | null = null;
    let result: string | null = null;
    let error: string | null = null;
    try {
      const { data: att } = await db
        .from("payment_attempts")
        .select("environment")
        .eq("external_reference", `sicoob:${txid}`)
        .maybeSingle();
      providerStatus = (
        await sicoobPix.getCob(att?.environment === "production" ? "production" : "sandbox", txid)
      ).status;
      const applied = await applySicoobCob(txid);
      result = applied.matched ? applied.result : null;
    } catch (e) {
      error = friendly(e, SicoobError as never);
    }
    const { data: order } = await db
      .from("orders")
      .select("status,payment_status,paid_at")
      .eq("id", data.orderId)
      .maybeSingle();
    const { data: items } = await db.from("order_items").select("id").eq("order_id", data.orderId);
    const ids = (items ?? []).map((i) => i.id);
    const { data: deliveries } = ids.length
      ? await db
          .from("order_item_deliveries")
          .select("status,delivered_at")
          .in("order_item_id", ids)
      : { data: [] };
    return {
      providerStatus,
      result,
      error,
      order,
      delivered: (deliveries ?? []).filter((d) => d.status === "delivered").length,
      items: ids.length,
    };
  });

/** Admin: cadastra o aviso automático (webhook) do Sicoob apontando para esta loja. */
export const registerSicoobWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        baseUrl: z.string().url(),
        environment: z.enum(["sandbox", "production"]).default("sandbox"),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await admin(context, "integrations:write");
    const token = process.env["SICOOB_WEBHOOK_TOKEN"];
    if (!token) throw new Error("Token do aviso automático não configurado.");
    const { sicoobPix, SicoobError } = await import("@/lib/sicoob.server");
    const url = `${new URL(data.baseUrl).origin}/api/public/webhooks/sicoob?t=${encodeURIComponent(token)}`;
    try {
      await sicoobPix.setWebhook(data.environment, url);
      return { ok: true };
    } catch (e) {
      throw new Error(friendly(e, SicoobError as never));
    }
  });

/**
 * Admin, SOMENTE ambiente de teste: a Sandbox do Sicoob não tem endpoint para simular o pagamento
 * (devolve dados fictícios aleatórios). Este botão aplica a mesma confirmação interna que o aviso
 * real aplicaria, para validar pedido PAGO → baixa → entrega. Recusado fora do ambiente de teste.
 */
export const simulateSicoobSandboxPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:write");
    const { txidForOrder } = await import("@/lib/sicoob.server");
    const { data: order } = await db
      .from("orders")
      .select("environment")
      .eq("id", data.orderId)
      .maybeSingle();
    if (order?.environment !== "sandbox") throw new Error("Só pedidos de teste.");
    const reference = `sicoob:${txidForOrder(data.orderId)}`;
    const { data: attempt } = await db
      .from("payment_attempts")
      .select("amount_cents,environment")
      .eq("external_reference", reference)
      .maybeSingle();
    if (!attempt || attempt.environment !== "sandbox")
      throw new Error("Cobrança de teste não encontrada.");
    const { data: result, error } = await db.rpc("pix_confirm_order_service", {
      _order_id: data.orderId,
      _reference: reference,
      _received_cents: attempt.amount_cents,
      _provider_status: "Sicoob SANDBOX simulado",
    });
    if (error) throw new Error(error.message);
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "pix.sandbox.simulate",
      entity_type: "order",
      entity_id: data.orderId,
      reason: "Simulação de pagamento (sandbox)",
    });
    return { result: String(result) };
  });

/**
 * Cliente: cria (ou reaproveita) a cobrança PIX REAL do próprio pedido no Sicoob de produção.
 * Criar a cobrança NUNCA marca o pedido como pago.
 */
export const createSicoobPixForOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { createOrderCob } = await import("@/lib/sicoob.server");
    return createOrderCob(context as never, data.orderId);
  });

/** Cliente: consulta o Sicoob (fonte de verdade) e aplica a confirmação/cancelamento. */
export const refreshSicoobOrderPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: order } = await db
      .from("orders")
      .select("id,user_id")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order || order.user_id !== context.userId) throw new Error("Pedido não encontrado.");
    const { applySicoobCob, txidForOrder } = await import("@/lib/sicoob.server");
    try {
      await applySicoobCob(txidForOrder(order.id), "manual");
    } catch (e) {
      console.error("sicoob-refresh", e instanceof Error ? e.message.slice(0, 80) : "erro");
    }
    const { data: after } = await db.from("orders").select("status").eq("id", order.id).single();
    return { orderStatus: after?.status ?? "awaiting_payment" };
  });
