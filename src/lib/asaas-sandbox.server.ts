/**
 * Asaas SANDBOX isolado (somente servidor). Usa só ASAAS_SANDBOX_API_KEY e a URL fixa do sandbox.
 * Nunca toca pedidos, estoque, entregas ou saldos: grava apenas em asaas_sandbox_tests.
 */
const BASE = "https://api-sandbox.asaas.com/v3";

function key() {
  const k = process.env["ASAAS_SANDBOX_API_KEY"];
  if (!k) throw new Error("Chave sandbox do Asaas não configurada.");
  if (k.startsWith("$aact_prod_"))
    throw new Error("A chave configurada é de produção — recusada no teste sandbox.");
  return k;
}

async function call<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      access_token: key(),
      "Content-Type": "application/json",
      "User-Agent": "FrancoContingencia",
    },
    body: body ? JSON.stringify(body) : null,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = `Asaas sandbox respondeu ${res.status}.`;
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

export type SandboxPayment = {
  id: string;
  status: string;
  value: number;
  externalReference: string | null;
  deleted?: boolean;
};

export const asaasSandbox = {
  getPayment: (id: string) => call<SandboxPayment>("GET", `/payments/${encodeURIComponent(id)}`),
  pixQrCode: (id: string) =>
    call<{ encodedImage: string; payload: string; expirationDate: string }>(
      "GET",
      `/payments/${encodeURIComponent(id)}/pixQrCode`,
    ),
  async testCustomer() {
    const ref = "franco-sandbox-test-customer";
    const found = await call<{ data: Array<{ id: string }> }>(
      "GET",
      `/customers?externalReference=${ref}&limit=1`,
    );
    if (found.data[0]) return found.data[0].id;
    // CPF fictício válido usado apenas no ambiente sandbox do Asaas.
    const c = await call<{ id: string }>("POST", "/customers", {
      name: "[SANDBOX] Cliente Teste Franco",
      cpfCnpj: "24971563792",
      externalReference: ref,
      notificationDisabled: true,
    });
    return c.id;
  },
  createPix: (
    customer: string,
    valueCents: number,
    externalReference: string,
    description = "[SANDBOX] Teste de PIX Franco — sem valor real",
  ) =>
    call<SandboxPayment>("POST", "/payments", {
      customer,
      billingType: "PIX",
      value: valueCents / 100,
      dueDate: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
      description,
      externalReference,
    }),
  deletePayment: (id: string) =>
    call<{ deleted: boolean }>("DELETE", `/payments/${encodeURIComponent(id)}`),
};

export const SANDBOX_PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);

export const SANDBOX_DEAD = new Set([
  "OVERDUE",
  "REFUNDED",
  "REFUND_REQUESTED",
  "CHARGEBACK_REQUESTED",
  "DELETED",
]);
/** Prazo do PIX de pedido (regra da loja): 3 minutos. */
export const ORDER_PIX_TTL_MS = 3 * 60_000;

/** Tolerância para avisos que chegam logo após o prazo (pagamento feito dentro dos 3 min). */
export const ORDER_PIX_GRACE_MS = 0; // sem tolerância: pagamento observado após o prazo vai para revisão manual

/** Regra única de prazo (webhook, consulta e rotina automática). */
export function pixDeadlineState(createdAt: string, now = Date.now()) {
  const deadline = new Date(createdAt).getTime() + ORDER_PIX_TTL_MS;
  return { deadline, expired: now > deadline, late: now > deadline + ORDER_PIX_GRACE_MS };
}

/**
 * Prazo decidido só pelo que é comprovado: o Asaas não informa a hora do pagamento (paymentDate /
 * clientPaymentDate trazem só o dia; dateCreated do webhook é a criação do evento, não do pagamento).
 * Por isso só vale "no prazo" quando o próprio servidor releu a cobrança como paga até o prazo.
 * Depois do prazo, sem prova → revisão manual, sem entrega.
 */
export function paymentIsLate(a: { deadline: number; now: number }) {
  return a.now > a.deadline;
}

/** Pedido de teste Asaas SANDBOX: mesma regra única do núcleo (asaas-order-core.server). */
export async function applyAsaasSandboxOrderPayment(paymentId: string, now = Date.now()) {
  const { applyAsaasOrderPayment } = await import("@/lib/asaas-order-core.server");
  return applyAsaasOrderPayment(SANDBOX_ORDER_CFG, paymentId, now);
}

/** Rotina automática: vence cobranças Asaas SANDBOX de pedidos com prazo esgotado. */
export async function expireAsaasSandboxOrders(limit = 10) {
  const { expireAsaasOrders } = await import("@/lib/asaas-order-core.server");
  return expireAsaasOrders(SANDBOX_ORDER_CFG, limit);
}

export const SANDBOX_ORDER_CFG = {
  environment: "sandbox" as const,
  prefix: "asaas-sbx:",
  label: "Asaas SANDBOX",
  client: {
    getPayment: (id: string) => asaasSandbox.getPayment(id),
    deletePayment: (id: string) => asaasSandbox.deletePayment(id),
  },
};
