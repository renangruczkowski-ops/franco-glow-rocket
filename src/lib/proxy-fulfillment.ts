// Máquina de estados da contratação Franco → compra no fornecedor. Módulo puro.
import type { MutationError } from "@/lib/proxybr-orders";

export type FulfillmentState =
  | "awaiting_payment"
  | "payment_confirmed"
  | "purchase_authorized"
  | "purchase_in_flight"
  | "provisioned"
  | "purchase_failed"
  | "indeterminate"
  | "manual_review"
  | "compensation_pending"
  | "manual_delivered";

export type FulfillmentAction =
  | "confirm_payment"
  | "authorize_purchase"
  | "claim"
  | "succeed"
  | "fail"
  | "mark_indeterminate"
  | "send_to_review"
  | "admin_retry"
  | "admin_mark_provisioned"
  | "admin_compensate"
  | "admin_mark_manual_delivered";

const T: Record<FulfillmentAction, [FulfillmentState[], FulfillmentState]> = {
  confirm_payment: [["awaiting_payment"], "payment_confirmed"],
  authorize_purchase: [["payment_confirmed"], "purchase_authorized"],
  claim: [["purchase_authorized"], "purchase_in_flight"],
  succeed: [["purchase_in_flight"], "provisioned"],
  fail: [["purchase_in_flight"], "purchase_failed"],
  mark_indeterminate: [["purchase_in_flight"], "indeterminate"],
  send_to_review: [["purchase_failed", "indeterminate"], "manual_review"],
  // Só após o Admin verificar no painel do fornecedor que NÃO houve compra.
  admin_retry: [["manual_review"], "purchase_authorized"],
  // Admin confirmou que a compra existe no fornecedor (ex.: após timeout).
  admin_mark_provisioned: [["manual_review"], "provisioned"],
  // Pagamento recebido, compra não será feita: compensação manual (sem reembolso automático).
  admin_compensate: [["manual_review", "purchase_failed"], "compensation_pending"],
  // Dono entregou fora da automação (comprou no fornecedor por conta própria). Estado final:
  // nenhuma transição sai de manual_delivered, então nenhuma rotina tenta comprar de novo.
  admin_mark_manual_delivered: [
    [
      "payment_confirmed",
      "purchase_authorized",
      "purchase_failed",
      "indeterminate",
      "manual_review",
    ],
    "manual_delivered",
  ],
};

export function transition(from: FulfillmentState, action: FulfillmentAction): FulfillmentState {
  const [allowed, to] = T[action];
  if (!allowed.includes(from))
    throw new Error(`Transição inválida: ${action} a partir de ${from}.`);
  return to;
}

/** Ações manuais exigem motivo auditado. */
export const MANUAL_ACTIONS: FulfillmentAction[] = [
  "send_to_review",
  "admin_retry",
  "admin_mark_provisioned",
  "admin_compensate",
  "admin_mark_manual_delivered",
];

/** Resultado da chamada ao fornecedor → próximo estado. Nunca volta para "authorized" sozinho. */
export function outcomeAfterAttempt(err: MutationError | null): {
  action: FulfillmentAction;
  needsReview: boolean;
} {
  if (!err) return { action: "succeed", needsReview: false };
  if (err.indeterminate) return { action: "mark_indeterminate", needsReview: true };
  return { action: "fail", needsReview: true };
}

/** Compra "presa" em andamento além do limite vira indeterminada (não repetida). */
export function isStaleInFlight(
  inFlightSince: string | null,
  now: number,
  limitMs = 5 * 60_000,
): boolean {
  return !!inFlightSince && now - Date.parse(inFlightSince) > limitMs;
}

export function idempotencyKeyFor(subscriptionId: string): string {
  return `proxy-fulfillment:${subscriptionId}`;
}

export type PaymentMethodRow = { code: string; enabled: boolean; gateway_configured: boolean };
export type CheckoutReadiness = {
  method: "wallet" | "pix";
  ready: boolean;
  blocked: string | null;
};

/**
 * Carteira: falta débito atômico no servidor (não existe função de débito com trava de saldo).
 * PIX: gateway não configurado. Cartão fora do escopo.
 */
export function checkoutReadiness(
  methods: PaymentMethodRow[],
  walletDebitAvailable: boolean,
): CheckoutReadiness[] {
  const pick = (c: string) => methods.find((m) => m.code === c);
  const w = pick("wallet");
  const p = pick("pix");
  return [
    {
      method: "wallet",
      ready: !!w?.enabled && !!w.gateway_configured && walletDebitAvailable,
      blocked: !w?.enabled
        ? "Carteira desligada."
        : !walletDebitAvailable
          ? "BLOCKED: débito atômico de carteira ainda não existe no servidor."
          : null,
    },
    {
      method: "pix",
      ready: !!p?.enabled && !!p.gateway_configured,
      blocked: !p?.gateway_configured
        ? "BLOCKED: gateway PIX não configurado."
        : !p.enabled
          ? "PIX desligado."
          : null,
    },
  ];
}

export type EnablementInput = {
  plan: {
    is_qa: boolean;
    active: boolean;
    price_cents: number;
    supplier_slug: string | null;
    product_kind: string;
  };
  supplier: {
    kind: string;
    available: boolean;
    removed_at: string | null;
    detail_fetched_at: string | null;
  } | null;
  pendingMappings: string[];
  termsFinal: boolean;
  resaleAuthorized: boolean;
  now: number;
};

/** Tudo que impede ligar um plano para venda real. Lista vazia = pode ser habilitado. */
export function planEnablementBlockers(i: EnablementInput): string[] {
  const b: string[] = [];
  if (i.plan.is_qa) b.push("Plano ainda marcado como teste.");
  if (!i.plan.supplier_slug) b.push("Sem vínculo com plano do fornecedor.");
  if (i.plan.price_cents <= 0) b.push("Sem preço Franco definido.");
  if (!i.supplier) b.push("Plano do fornecedor não sincronizado.");
  else {
    if (i.supplier.removed_at || !i.supplier.available) b.push("Fornecedor indica indisponível.");
    if (i.supplier.kind !== i.plan.product_kind)
      b.push("Tipo do plano não confere com o fornecedor.");
    if (
      !i.supplier.detail_fetched_at ||
      i.now - Date.parse(i.supplier.detail_fetched_at) > 24 * 3600_000
    )
      b.push("Detalhes do fornecedor desatualizados.");
  }
  for (const p of i.pendingMappings) b.push(`Mapeamento: ${p}`);
  if (!i.termsFinal) b.push("BLOCKED: termos com NOTA INTERNA/[PREENCHER DATA].");
  if (!i.resaleAuthorized) b.push("BLOCKED: autorização de revenda não confirmada.");
  return b;
}

/**
 * Nova tentativa ou "entregue" manual só depois de o Admin consultar a ProxyBR e confirmar.
 * Evita compra duplicada após resultado incerto.
 */
export function manualActionError(
  action: FulfillmentAction,
  supplierChecked: boolean,
): string | null {
  if ((action === "admin_retry" || action === "admin_mark_provisioned") && !supplierChecked) {
    return "Confirme que consultou o pedido no painel do fornecedor antes desta ação.";
  }
  return null;
}

export const STATE_LABEL: Record<FulfillmentState, string> = {
  awaiting_payment: "Aguardando pagamento",
  payment_confirmed: "Pagamento confirmado",
  purchase_authorized: "Compra autorizada",
  purchase_in_flight: "Enviando",
  provisioned: "Entregue",
  purchase_failed: "Falha",
  indeterminate: "Resultado incerto",
  manual_review: "Revisão manual",
  compensation_pending: "Compensação pendente",
  manual_delivered: "Entregue manualmente",
};
