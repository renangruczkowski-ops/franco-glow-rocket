/**
 * Asaas de PRODUÇÃO para PIX de pedidos do checkout (somente servidor).
 * Ambiente explícito: exige ASAAS_ENVIRONMENT="production" e chave cadastrada;
 * qualquer divergência recusa. Criar cobrança exige também ASAAS_CHARGES_ENABLED="true".
 */
import type { AsaasOrderCfg, AsaasOrderPayment } from "@/lib/asaas-order-core.server";
import { mayProcessAsaasControlledTest } from "@/lib/asaas-controlled-test.server";

const BASE = "https://api.asaas.com/v3";
export const ASAAS_PROD_PREFIX = "asaas-prd:";

export function asaasProductionStatus() {
  const key = process.env["ASAAS_API_KEY"] ?? "";
  const envOk = process.env["ASAAS_ENVIRONMENT"] === "production";
  const keyOk = Boolean(key);
  return {
    environmentDeclared: envOk,
    productionKey: keyOk,
    webhookToken: Boolean(process.env["ASAAS_WEBHOOK_TOKEN"]),
    chargesEnabled: process.env["ASAAS_CHARGES_ENABLED"] === "true",
    configured: envOk && keyOk && Boolean(process.env["ASAAS_WEBHOOK_TOKEN"]),
  };
}

function key() {
  const s = asaasProductionStatus();
  if (!s.environmentDeclared || !s.productionKey)
    throw new Error("Asaas de produção não configurado (ambiente/chave).");
  return process.env["ASAAS_API_KEY"]!;
}

async function call<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        access_token: key(),
        "Content-Type": "application/json",
        "User-Agent": "FrancoContingencia",
      },
      body: body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error("Sem resposta do Asaas.");
  }
  const text = await res.text();
  if (!res.ok) {
    let msg = `Asaas respondeu ${res.status}.`;
    try {
      const j = JSON.parse(text) as { errors?: Array<{ description?: string }> };
      if (j.errors?.[0]?.description) msg = j.errors[0].description;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return JSON.parse(text) as T;
}

export const asaasProd = {
  getPayment: (id: string) => call<AsaasOrderPayment>("GET", `/payments/${encodeURIComponent(id)}`),
  transaction: (id: string) =>
    call<{
      id: string;
      payment: string;
      status: string;
      type: string;
      value: number;
      refundedValue: number;
      effectiveDate: string;
    }>("GET", `/pix/transactions/${encodeURIComponent(id)}`),
  deletePayment: (id: string) =>
    call<{ deleted: boolean }>("DELETE", `/payments/${encodeURIComponent(id)}`),
  pixQrCode: (id: string) =>
    call<{ encodedImage: string; payload: string; expirationDate: string }>(
      "GET",
      `/payments/${encodeURIComponent(id)}/pixQrCode`,
    ),
  async findByExternalReference(ref: string) {
    const r = await call<{ data: AsaasOrderPayment[] }>(
      "GET",
      `/payments?externalReference=${encodeURIComponent(ref)}&limit=5`,
    );
    if (r.data.length > 1) throw new Error("Cobranças conflitantes; revisão necessária.");
    return r.data[0] ?? null;
  },
  async customer(input: { userId: string; name: string; cpfCnpj: string; email: string | null }) {
    if (process.env["ASAAS_CHARGES_ENABLED"] !== "true")
      throw new Error("Cobranças Asaas de produção desligadas.");
    const ref = `user:${input.userId}`;
    const found = await call<{ data: Array<{ id: string }> }>(
      "GET",
      `/customers?externalReference=${encodeURIComponent(ref)}&limit=1`,
    );
    if (found.data[0]) return found.data[0].id;
    const c = await call<{ id: string }>("POST", "/customers", {
      name: input.name,
      cpfCnpj: input.cpfCnpj,
      email: input.email ?? undefined,
      externalReference: ref,
      notificationDisabled: true,
    });
    return c.id;
  },
  createPix(customer: string, valueCents: number, externalReference: string, description: string) {
    if (process.env["ASAAS_CHARGES_ENABLED"] !== "true")
      throw new Error("Cobranças Asaas de produção desligadas.");
    return call<AsaasOrderPayment>("POST", "/payments", {
      customer,
      billingType: "PIX",
      value: valueCents / 100,
      dueDate: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
      description,
      externalReference,
    });
  },
};

export const PRODUCTION_ORDER_CFG: AsaasOrderCfg = {
  environment: "production",
  prefix: ASAAS_PROD_PREFIX,
  label: "Asaas PRODUÇÃO",
  client: {
    getPayment: (id) => asaasProd.getPayment(id),
    deletePayment: (id) => asaasProd.deletePayment(id),
    paymentTime: async (payment) => {
      if (!payment.pixTransaction) return null;
      const transaction = await asaasProd.transaction(payment.pixTransaction);
      // Official transaction docs show seconds, but no timezone guarantee. Never assume UTC-3.
      // Require explicit offset AND seconds; naive/date-only/minute-only timestamps require review.
      if (
        transaction.id !== payment.pixTransaction ||
        transaction.payment !== payment.id ||
        transaction.status !== "DONE" ||
        transaction.type !== "CREDIT" ||
        Math.round(transaction.value * 100) !== Math.round(payment.value * 100) ||
        transaction.refundedValue > 0 ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
          transaction.effectiveDate,
        )
      )
        return null;
      const time = Date.parse(transaction.effectiveDate);
      // Treat second precision conservatively: the last millisecond of that second must fit.
      return Number.isFinite(time) ? Math.floor(time / 1000) * 1000 + 999 : null;
    },
  },
};

export async function applyAsaasProductionOrder(paymentId: string) {
  if (!(await mayProcessAsaasControlledTest({ paymentId }))) return { result: "restricted_test" };
  const { applyAsaasOrderPayment } = await import("@/lib/asaas-order-core.server");
  return applyAsaasOrderPayment(PRODUCTION_ORDER_CFG, paymentId);
}

export async function expireAsaasProductionOrders(limit = 10) {
  return reconcileAsaasProductionOrders(limit);
}

/** Bounded queue: reconcile ambiguous creation with GET only; retry original-unit delivery. */
export async function reconcileAsaasProductionOrders(limit = 4) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const candidates = await db.rpc(
    "asaas_prd_recovery_candidates" as never,
    { p_limit: limit } as never,
  );
  if (candidates.error) throw new Error("Falha ao consultar conciliação.");
  const rows = candidates.data as Array<{
    id: string;
    order_id: string;
    external_reference: string;
    amount_cents: number;
  }> | null;
  const out: Array<{ result: string }> = [];
  for (const row of rows ?? []) {
    try {
      if (!(await mayProcessAsaasControlledTest({ orderId: row.order_id }))) {
        out.push({ result: "restricted_test" });
        continue;
      }
      let ref = row.external_reference;
      if (ref.startsWith("asaas-prd-pending:")) {
        const payment = await asaasProd.findByExternalReference(`order:${row.order_id}`);
        if (
          !payment ||
          payment.externalReference !== `order:${row.order_id}` ||
          Math.round(payment.value * 100) !== Number(row.amount_cents)
        ) {
          out.push({ result: "creation_review" });
          continue;
        }
        ref = `${ASAAS_PROD_PREFIX}${payment.id}`;
        const saved = await db
          .from("payment_attempts")
          .update({ external_reference: ref, failure_reason: null })
          .eq("id", row.id)
          .eq("external_reference", row.external_reference);
        if (saved.error) throw new Error("Falha ao conciliar criação.");
      }
      out.push({
        result: (await applyAsaasProductionOrder(ref.slice(ASAAS_PROD_PREFIX.length))).result,
      });
    } catch {
      out.push({ result: "retry" });
    }
  }
  return out;
}

/**
 * Cria (ou reaproveita) a cobrança PIX Asaas de PRODUÇÃO de um pedido do próprio cliente.
 * A tentativa é registrada ANTES de chamar o Asaas (marcador por pedido), então cliques repetidos
 * nunca criam duas cobranças; se a criação falhar sem resposta, procura a cobrança pelo pedido.
 */
export async function createOrderAsaasPix(context: { userId: string }, orderId: string) {
  const configuration = asaasProductionStatus();
  if (!configuration.configured || !configuration.chargesEnabled)
    throw new Error("Cobranças Asaas de produção desligadas.");
  if (!(await mayProcessAsaasControlledTest({ orderId, userId: context.userId })))
    throw new Error("Asaas restrito ao pedido Admin de teste autorizado.");
  const { orderPixProvider } = await import("@/lib/pix-provider.server");
  if ((await orderPixProvider(orderId)) !== "asaas")
    throw new Error("O pedido pertence a outro provedor.");
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: order } = await db
    .from("orders")
    .select("id,order_number,user_id,status,total_cents,environment")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.user_id !== context.userId) throw new Error("Pedido não encontrado.");
  if (order.environment !== "production") throw new Error("Este pedido não é de produção.");
  if (order.status !== "awaiting_payment" || order.total_cents <= 0)
    throw new Error("Este pedido não está aguardando pagamento.");
  if (Number(order.total_cents) < 500)
    throw new Error("O valor mínimo para pagamento por PIX é R$ 5,00.");
  const placeholder = `asaas-prd-pending:${order.id}`;
  const { data: existing } = await db
    .from("payment_attempts")
    .select("id,external_reference,status,created_at")
    .eq("order_id", order.id)
    .like("external_reference", "asaas-prd%")
    .maybeSingle();
  let paymentId: string;
  if (existing) {
    if (existing.status !== "pending")
      throw new Error("Esta cobrança não está mais ativa. Faça um novo pedido.");
    if ((existing.external_reference ?? "").startsWith("asaas-prd-pending:")) {
      const recovered = await asaasProd.findByExternalReference(`order:${order.id}`);
      if (
        !recovered ||
        recovered.status !== "PENDING" ||
        recovered.deleted ||
        Math.round(recovered.value * 100) !== Number(order.total_cents)
      )
        throw new Error("Criação indeterminada; aguarde conciliação, sem gerar outra cobrança.");
      const saved = await db
        .from("payment_attempts")
        .update({ external_reference: `${ASAAS_PROD_PREFIX}${recovered.id}`, failure_reason: null })
        .eq("id", existing.id);
      if (saved.error) throw new Error("Não foi possível conciliar a cobrança.");
      paymentId = recovered.id;
    } else paymentId = (existing.external_reference ?? "").slice(ASAAS_PROD_PREFIX.length);
  } else {
    const ins = await db
      .from("payment_attempts")
      .insert({
        order_id: order.id,
        method: "pix",
        amount_cents: order.total_cents,
        status: "pending",
        external_reference: placeholder,
        environment: "production",
      })
      .select("id")
      .single();
    if (ins.error)
      throw new Error(
        ins.error.code === "23505"
          ? "O PIX deste pedido ainda está sendo gerado. Aguarde alguns segundos."
          : "Não foi possível iniciar o pagamento.",
      );
    try {
      const [{ data: prof }, { data: ident }, { data: u }] = await Promise.all([
        db
          .from("profiles")
          .select("cpf,username,email")
          .eq("user_id", context.userId)
          .maybeSingle(),
        db
          .from("customer_identity")
          .select("person_type,company_name,cnpj")
          .eq("user_id", context.userId)
          .maybeSingle(),
        db.auth.admin.getUserById(context.userId),
      ]);
      const pj = ident?.person_type === "pj" && ident.cnpj;
      const doc = pj ? String(ident?.cnpj ?? "") : String(prof?.cpf ?? "");
      if (!doc) throw new Error("Dados de identificação ausentes.");
      const customer = await asaasProd.customer({
        userId: context.userId,
        name: (pj ? ident?.company_name : prof?.username) || "Cliente",
        cpfCnpj: doc,
        email: u?.user?.email ?? prof?.email ?? null,
      });
      const ref = `order:${order.id}`;
      let p: AsaasOrderPayment;
      try {
        p = await asaasProd.createPix(
          customer,
          Number(order.total_cents),
          ref,
          `Pedido #${order.order_number} - Franco Contingencia`,
        );
      } catch (e) {
        const found = await asaasProd.findByExternalReference(ref).catch(() => null);
        if (!found) throw e;
        p = found;
      }
      if (Math.round(p.value * 100) !== Number(order.total_cents) || p.externalReference !== ref)
        throw new Error("Cobrança divergente.");
      paymentId = p.id;
      const saved = await db
        .from("payment_attempts")
        .update({ external_reference: `${ASAAS_PROD_PREFIX}${p.id}` })
        .eq("id", ins.data.id);
      if (saved.error) throw new Error("Falha ao registrar cobrança; revisão necessária.");
      await db.from("order_events").insert({
        order_id: order.id,
        event_type: "payment_created",
        description: `Cobrança PIX Asaas criada (aguardando pagamento). ${p.id}.`,
      });
    } catch (e) {
      // Never remove an ambiguous creation claim: retry must not POST again.
      await db
        .from("payment_attempts")
        .update({
          failure_reason:
            "Criação indeterminada; conciliar pelo pedido antes de qualquer nova cobrança.",
        })
        .eq("id", ins.data.id);
      await db.from("order_events").insert({
        order_id: order.id,
        event_type: "payment_error",
        description: `Asaas: ${(e instanceof Error ? e.message : "erro").slice(0, 120)}`,
      });
      throw new Error("Não foi possível gerar o PIX agora. Tente novamente em instantes.");
    }
  }
  const qr = await asaasProd.pixQrCode(paymentId);
  const { data: att } = await db
    .from("payment_attempts")
    .select("created_at")
    .eq("external_reference", `${ASAAS_PROD_PREFIX}${paymentId}`)
    .single();
  const { pixDeadlineState } = await import("@/lib/asaas-sandbox.server");
  return {
    copyPaste: qr.payload,
    image: qr.encodedImage,
    amountCents: Number(order.total_cents),
    status: "ATIVA",
    expiresAt: new Date(att ? pixDeadlineState(att.created_at).deadline : Date.now()).toISOString(),
  };
}

// Somente eventos aceitos pela API de webhooks do Asaas (RECEIVED_IN_CASH não é um evento de aviso).
const WEBHOOK_EVENTS = [
  "PAYMENT_CREATED",
  "PAYMENT_UPDATED",
  "PAYMENT_RECEIVED",
  "PAYMENT_CONFIRMED",
  "PAYMENT_OVERDUE",
  "PAYMENT_DELETED",
  "PAYMENT_RESTORED",
  "PAYMENT_REFUNDED",
];

/**
 * Admin: cadastra/atualiza o aviso automático (webhook) de PRODUÇÃO no Asaas apontando para esta loja.
 * Usa o token do servidor (ASAAS_WEBHOOK_TOKEN) como authToken — nunca expõe nem recebe segredo do cliente.
 * Somente configuração; nenhuma cobrança é criada.
 */
export async function ensureProductionWebhook(siteUrl: string) {
  if (!asaasProductionStatus().configured)
    throw new Error("Asaas de produção não configurado (ambiente, chave e token do aviso).");
  const url = `${new URL(siteUrl).origin}/api/public/webhooks/asaas`;
  const account = await call<{ name?: string; email?: string; loginEmail?: string }>(
    "GET",
    "/myAccount",
  );
  const email = account.email ?? account.loginEmail;
  if (!email) throw new Error("Conta Asaas sem e-mail para o aviso automático.");
  const body = {
    name: "Franco Contingência — pedidos PIX",
    url,
    email,
    enabled: true,
    interrupted: false,
    apiVersion: 3,
    authToken: process.env["ASAAS_WEBHOOK_TOKEN"]!,
    sendType: "SEQUENTIALLY",
    events: WEBHOOK_EVENTS,
  };
  const list = await call<{ data?: Array<{ id: string; url?: string }> }>(
    "GET",
    "/webhooks?limit=100",
  );
  const existing = (list.data ?? []).find((w) => w.url === url);
  if (existing) await call("PUT", `/webhooks/${existing.id}`, body);
  else await call("POST", "/webhooks", body);
  return { url, events: WEBHOOK_EVENTS.length, accountName: account.name ?? null };
}
