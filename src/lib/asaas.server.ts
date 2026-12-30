/**
 * Cliente Asaas (somente servidor). A chave ASAAS_API_KEY nunca sai daqui.
 * Criar cobranças exige ASAAS_CHARGES_ENABLED === "true" (desligado por padrão).
 */

export type AsaasEnv = "production" | "sandbox";

export class AsaasError extends Error {
  constructor(
    message: string,
    public code: "not_configured" | "gate_closed" | "http" | "network" | "bad_response",
    public status?: number,
  ) {
    super(message);
  }
}

function config() {
  const key = process.env["ASAAS_API_KEY"];
  if (!key) throw new AsaasError("Asaas não configurado.", "not_configured");
  const declared = process.env["ASAAS_ENVIRONMENT"];
  if (declared !== "production" && declared !== "sandbox")
    throw new AsaasError("Ambiente Asaas não configurado.", "not_configured");
  const environment: AsaasEnv = declared;
  const base =
    environment === "production" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
  return { key, environment, base };
}

export function asaasEnvironment(): AsaasEnv | null {
  try {
    return config().environment;
  } catch {
    return null;
  }
}

export function chargesEnabled(): boolean {
  return process.env["ASAAS_CHARGES_ENABLED"] === "true";
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const { key, base } = config();
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers: {
        access_token: key,
        "Content-Type": "application/json",
        "User-Agent": "FrancoContingencia",
      },
      body: body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new AsaasError("Sem resposta do Asaas.", "network");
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
    throw new AsaasError(msg, "http", res.status);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AsaasError("Resposta inválida do Asaas.", "bad_response");
  }
}

export type AsaasPayment = {
  id: string;
  status: string;
  value: number;
  billingType: string;
  externalReference: string | null;
  invoiceUrl?: string;
  dueDate?: string;
};

export const asaas = {
  account: () =>
    call<{ status: string; name: string; personType: string }>("GET", "/myAccount/commercialInfo/"),
  balance: () => call<{ balance: number }>("GET", "/finance/balance"),
  getPayment: (id: string) => call<AsaasPayment>("GET", `/payments/${encodeURIComponent(id)}`),
  async findPaymentByExternalReference(externalReference: string) {
    const found = await call<{ data: AsaasPayment[] }>(
      "GET",
      `/payments?externalReference=${encodeURIComponent(externalReference)}&limit=1`,
    );
    return found.data[0] ?? null;
  },
  pixQrCode: (id: string) =>
    call<{ encodedImage: string; payload: string; expirationDate: string }>(
      "GET",
      `/payments/${encodeURIComponent(id)}/pixQrCode`,
    ),

  async findOrCreateCustomer(input: {
    name: string;
    cpfCnpj: string;
    email?: string | null;
    externalReference: string;
  }) {
    const found = await call<{ data: Array<{ id: string }> }>(
      "GET",
      `/customers?externalReference=${encodeURIComponent(input.externalReference)}&limit=1`,
    );
    if (found.data[0]) return found.data[0].id;
    const created = await call<{ id: string }>("POST", "/customers", {
      ...input,
      notificationDisabled: true,
    });
    return created.id;
  },

  /** Cria cobrança (PIX ou boleto). Bloqueado enquanto a trava estiver desligada. */
  async createPayment(input: {
    customer: string;
    billingType: "PIX" | "BOLETO";
    valueCents: number;
    dueDate: string;
    description: string;
    externalReference: string;
  }) {
    if (!chargesEnabled())
      throw new AsaasError("Cobranças reais desligadas (trava do servidor).", "gate_closed");
    return call<AsaasPayment>("POST", "/payments", {
      customer: input.customer,
      billingType: input.billingType,
      value: input.valueCents / 100,
      dueDate: input.dueDate,
      description: input.description,
      externalReference: input.externalReference,
    });
  },
};

/** Status Asaas que significam dinheiro recebido. */
export const PAID_STATUSES = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
export const FAILED_STATUSES = new Set([
  "OVERDUE",
  "REFUNDED",
  "DELETED",
  "CHARGEBACK_REQUESTED",
  "CHARGEBACK_DISPUTE",
  "REFUND_REQUESTED",
]);

/**
 * Aplica o status real do Asaas (sempre relido da API, nunca do corpo do webhook)
 * à tentativa de pagamento e ao pedido. Idempotente.
 */
export async function applyAsaasPayment(payment: AsaasPayment) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: topup } = await db
    .from("wallet_topups")
    .select("id,status,amount_cents")
    .eq("provider_payment_id", payment.id)
    .maybeSingle();
  if (topup) {
    if (topup.status === "confirmed") return { matched: true as const, changed: false };
    if (PAID_STATUSES.has(payment.status)) {
      const { data: confirmed, error } = await db.rpc("confirm_wallet_topup_service", {
        _topup_id: topup.id,
        _received_cents: Math.round(payment.value * 100),
        _provider_status: payment.status,
      });
      if (error) throw error;
      return { matched: true as const, changed: Boolean(confirmed) };
    }
    if (FAILED_STATUSES.has(payment.status) && topup.status === "pending") {
      await db
        .from("wallet_topups")
        .update({ status: "failed", failure_reason: `Asaas: ${payment.status}` })
        .eq("id", topup.id);
      return { matched: true as const, changed: true };
    }
    return { matched: true as const, changed: false };
  }
  const { data: attempt } = await db
    .from("payment_attempts")
    .select("id,order_id,status,amount_cents")
    .eq("external_reference", `asaas:${payment.id}`)
    .maybeSingle();
  if (!attempt) return { matched: false as const };
  if (attempt.status === "confirmed") return { matched: true as const, changed: false };
  if (PAID_STATUSES.has(payment.status)) {
    if (Math.round(payment.value * 100) < attempt.amount_cents) {
      await db
        .from("payment_attempts")
        .update({ failure_reason: "Valor recebido menor que o cobrado — revisão manual." })
        .eq("id", attempt.id);
      return { matched: true as const, changed: false };
    }
    await db.from("payment_attempts").update({ status: "confirmed" }).eq("id", attempt.id);
    const { data: order } = await db
      .from("orders")
      .select("status")
      .eq("id", attempt.order_id)
      .maybeSingle();
    if (order?.status === "awaiting_payment") {
      await db
        .from("orders")
        .update({ status: "paid", payment_status: "confirmed", paid_at: new Date().toISOString() })
        .eq("id", attempt.order_id);
      await db.from("order_events").insert({
        order_id: attempt.order_id,
        event_type: "payment_confirmed",
        from_status: "awaiting_payment",
        to_status: "paid",
        description: `Pagamento confirmado pelo Asaas (${payment.billingType}).`,
      });
    }
    return { matched: true as const, changed: true };
  }
  if (FAILED_STATUSES.has(payment.status) && attempt.status === "pending") {
    await db
      .from("payment_attempts")
      .update({ status: "failed", failure_reason: `Asaas: ${payment.status}` })
      .eq("id", attempt.id);
    return { matched: true as const, changed: true };
  }
  return { matched: true as const, changed: false };
}
