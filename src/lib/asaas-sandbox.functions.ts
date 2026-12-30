import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Mesmo mecanismo do restante do Admin: userId vem do token validado pelo middleware,
// papel lido de user_roles no servidor. Falha de consulta ≠ "não é Super Admin".
async function superAdmin(context: { userId: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (error) throw new Error("Não foi possível validar o acesso administrativo.");
  if (!data) throw new Error("Apenas Super Admin pode usar o teste sandbox do Asaas.");
  return supabaseAdmin;
}

/** Cria uma cobrança PIX de R$ 5,00 no SANDBOX, isolada de pedidos/estoque/saldos. */
export const createAsaasSandboxPix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await superAdmin(context as never);
    const { asaasSandbox } = await import("@/lib/asaas-sandbox.server");
    const { data: row, error } = await db
      .from("asaas_sandbox_tests")
      .insert({ value_cents: 500, created_by: context.userId })
      .select("id")
      .single();
    if (error) throw new Error("Não foi possível registrar o teste.");
    const customer = await asaasSandbox.testCustomer();
    const p = await asaasSandbox.createPix(customer, 500, `sandbox-test:${row.id}`);
    await db
      .from("asaas_sandbox_tests")
      .update({ asaas_payment_id: p.id, provider_status: p.status })
      .eq("id", row.id);
    const qr = await asaasSandbox.pixQrCode(p.id);
    return { testId: row.id, paymentId: p.id, image: qr.encodedImage, copyPaste: qr.payload };
  });

export const getAsaasSandboxState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await superAdmin(context as never);
    const [{ data: tests }, { data: log }] = await Promise.all([
      db
        .from("asaas_sandbox_tests")
        .select(
          "id,asaas_payment_id,value_cents,status,provider_status,confirm_count,confirmed_at,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(10),
      db
        .from("asaas_sandbox_webhook_log")
        .select("id,event_type,payment_id,outcome,received_at")
        .order("received_at", { ascending: false })
        .limit(30),
    ]);
    return {
      tests: tests ?? [],
      log: log ?? [],
      tokenConfigured: Boolean(process.env["ASAAS_SANDBOX_WEBHOOK_TOKEN"]),
    };
  });

const SANDBOX_PRODUCT = "[TESTE] Asaas Sandbox R$5";

async function orderView(db: any, orderId: string) {
  const { data: order } = await db
    .from("orders")
    .select(
      "id,order_number,status,payment_status,payment_method,total_cents,environment,paid_at,created_at",
    )
    .eq("id", orderId)
    .single();
  const { data: items } = await db.from("order_items").select("id").eq("order_id", orderId);
  const ids = (items ?? []).map((i: { id: string }) => i.id);
  const { data: del } = ids.length
    ? await db
        .from("order_item_deliveries")
        .select("status,delivery_reference")
        .in("order_item_id", ids)
    : { data: [] };
  const { data: attempts } = await db
    .from("payment_attempts")
    .select("status,external_reference,amount_cents")
    .eq("order_id", orderId);
  return { order, deliveries: del ?? [], attempts: attempts ?? [] };
}

/**
 * Super Admin: pedido de TESTE real (ambiente sandbox, produto sandbox oculto, estoque fictício)
 * + cobrança PIX no Asaas Sandbox. Preço vem do banco; uma cobrança por pedido (índice único).
 */
export const startAsaasSandboxOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ idempotencyKey: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context as never);
    const { asaasSandbox } = await import("@/lib/asaas-sandbox.server");
    const { data: product } = await db
      .from("products")
      .select("id,is_sandbox")
      .eq("name", SANDBOX_PRODUCT)
      .eq("is_sandbox", true)
      .is("archived_at", null)
      .maybeSingle();
    if (!product) throw new Error("Produto de teste sandbox não encontrado.");
    const { data: orderId, error } = await db.rpc("pix_create_test_order_service", {
      _actor: context.userId,
      _target: context.userId,
      _product_id: product.id,
      _idempotency_key: `asaas-sbx:${data.idempotencyKey}`,
      _provider: "asaas",
    });
    if (error)
      throw new Error(
        error.message === "Nenhuma unidade disponível" ? "Sem estoque de teste." : error.message,
      );
    const id = String(orderId);
    const { data: order } = await db
      .from("orders")
      .select("id,user_id,environment,total_cents,order_number,status")
      .eq("id", id)
      .single();
    if (!order || order.user_id !== context.userId || order.environment !== "sandbox")
      throw new Error("Pedido de teste inválido.");
    if (order.status !== "awaiting_payment")
      throw new Error("Este pedido de teste não está aguardando pagamento.");

    const placeholder = `asaas-sbx-pending:${id}`;
    const ins = await db
      .from("payment_attempts")
      .insert({
        order_id: id,
        method: "pix",
        amount_cents: order.total_cents,
        status: "pending",
        external_reference: placeholder,
        environment: "sandbox",
      })
      .select("id")
      .single();
    let paymentId: string;
    if (ins.error) {
      if (ins.error.code !== "23505") throw new Error("Não foi possível registrar a cobrança.");
      const { data: ex } = await db
        .from("payment_attempts")
        .select("external_reference")
        .eq("order_id", id)
        .like("external_reference", "asaas-sbx%")
        .in("status", ["pending", "confirmed"])
        .maybeSingle();
      if (!ex || (ex.external_reference ?? "").startsWith("asaas-sbx-pending:"))
        throw new Error("Cobrança deste pedido já está sendo gerada. Aguarde.");
      paymentId = (ex.external_reference ?? "").slice("asaas-sbx:".length);
    } else {
      try {
        const customer = await asaasSandbox.testCustomer();
        const p = await asaasSandbox.createPix(
          customer,
          Number(order.total_cents),
          `order:${id}`,
          `[SANDBOX] Pedido de teste #${order.order_number} — sem valor real`,
        );
        paymentId = p.id;
        await db
          .from("payment_attempts")
          .update({ external_reference: `asaas-sbx:${p.id}` })
          .eq("id", ins.data.id);
        await db.from("order_events").insert({
          order_id: id,
          event_type: "pix_created",
          description: `Cobrança Asaas SANDBOX ${p.id} criada.`,
        });
      } catch (e) {
        await db.from("payment_attempts").delete().eq("id", ins.data.id);
        throw new Error(e instanceof Error ? e.message : "Falha no Asaas Sandbox.");
      }
    }
    const qr = await asaasSandbox.pixQrCode(paymentId);
    const { data: att } = await db
      .from("payment_attempts")
      .select("created_at")
      .eq("external_reference", `asaas-sbx:${paymentId}`)
      .single();
    const { pixDeadlineState } = await import("@/lib/asaas-sandbox.server");
    return {
      orderId: id,
      orderNumber: order.order_number,
      paymentId,
      amountCents: Number(order.total_cents),
      image: qr.encodedImage,
      copyPaste: qr.payload,
      expirationDate: qr.expirationDate,
      expiresAt: att ? pixDeadlineState(att.created_at).deadline : Date.now(),
    };
  });

/** Super Admin (dono do pedido): relê a cobrança no Asaas e aplica a mesma regra do webhook. */
export const checkAsaasSandboxOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context as never);
    const { data: order } = await db
      .from("orders")
      .select("user_id,environment")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order || order.user_id !== context.userId || order.environment !== "sandbox")
      throw new Error("Pedido não encontrado.");
    const { data: att } = await db
      .from("payment_attempts")
      .select("external_reference")
      .eq("order_id", data.orderId)
      .like("external_reference", "asaas-sbx:%")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    let result: string | null = null;
    let providerStatus: string | null = null;
    if (att) {
      const { applyAsaasSandboxOrderPayment } = await import("@/lib/asaas-sandbox.server");
      const r = await applyAsaasSandboxOrderPayment(
        (att.external_reference ?? "").slice("asaas-sbx:".length),
      );
      result = r.result;
      providerStatus = (r as { providerStatus?: string }).providerStatus ?? null;
    }
    return { result, providerStatus, ...(await orderView(db, data.orderId)) };
  });

/** Super Admin: compra do mesmo produto de teste com SALDO SANDBOX (fluxo de crédito interno existente). */
export const payAsaasSandboxWithWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ idempotencyKey: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context as never);
    const { data: product } = await db
      .from("products")
      .select("id")
      .eq("name", SANDBOX_PRODUCT)
      .eq("is_sandbox", true)
      .maybeSingle();
    if (!product) throw new Error("Produto de teste sandbox não encontrado.");
    const { data: id, error } = await db.rpc("create_sandbox_order_service", {
      _actor: context.userId,
      _target: context.userId,
      _product_id: product.id,
      _quantity: 1,
      _idempotency_key: `asaas-sbx-wallet:${data.idempotencyKey}`,
    });
    if (error)
      throw new Error(
        error.message.includes("INSUFFICIENT_SANDBOX_BALANCE")
          ? "Saldo sandbox insuficiente."
          : error.message,
      );
    return orderView(db, String(id));
  });
