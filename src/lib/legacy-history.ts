import { csvRow } from "@/lib/csv-safe";
import { safeIlikeTerm } from "@/lib/pg-search";

/**
 * Histórico recuperado (legacy_customers / legacy_orders): registros somente
 * leitura vindos do painel oficial. NÃO são contas autenticadas nem pedidos
 * operacionais — nunca disparam cobrança, entrega, estoque, pontos ou avisos.
 */
export const LEGACY_PAGE_SIZE = 25;
export const LEGACY_EXPORT_LIMIT = 5000;

export const LEGACY_CUSTOMER_STATUS_LABEL: Record<string, string> = {
  active: "Ativo",
  blocked: "Bloqueado",
  pending: "Pendente",
  unknown: "Desconhecido",
};
export const LEGACY_ORDER_STATUS_LABEL: Record<string, string> = {
  completed: "Concluído",
  delivered: "Entregue",
  awaiting_delivery: "Aguardando entrega",
  awaiting_payment: "Aguardando pagamento",
  cancelled: "Cancelado",
};

export function pageRange(
  page: number,
  size: number = LEGACY_PAGE_SIZE,
): { from: number; to: number } {
  const p = Math.max(1, Math.floor(page) || 1);
  return { from: (p - 1) * size, to: p * size - 1 };
}

/** Termo de busca seguro para `or(...ilike...)`; vazio quando nada resta. */
export function legacySearchTerm(raw: string): string {
  return safeIlikeTerm(raw).slice(0, 120);
}

export const centsToBrl = (cents: number | null | undefined): string =>
  cents == null
    ? "—"
    : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export type LegacyCustomerRow = {
  id: string;
  sourceKey: string;
  position: number | null;
  name: string;
  email: string | null;
  status: string;
  statusOriginal: string;
  totalCents: number | null;
  sourceRef: string | null;
  authLink: string;
  updatedAt: string;
};
export type LegacyOrderRow = {
  id: string;
  sourceKey: string;
  orderNumber: string;
  status: string;
  payment: string;
  method: string;
  totalCents: number;
  environment: string;
  orderedAt: string | null;
  orderedAtOriginal: string;
  customerEmail: string | null;
  linkProof: string | null;
};

type CustomerDb = {
  id: string;
  source_key: string;
  source_position: number | null;
  display_name: string;
  email_normalized: string | null;
  status: string;
  status_original: string;
  total_displayed_cents: number | string | null;
  source_ref: string | null;
  auth_link: string;
  updated_at: string;
};
type OrderDb = {
  id: string;
  source_key: string;
  order_number: string;
  status_original: string;
  payment_original: string;
  payment_method: string;
  total_cents: number | string;
  environment: string;
  ordered_at: string | null;
  ordered_at_original: string;
  customer_email_normalized: string | null;
  email_link_proof: string | null;
};

const num = (v: number | string | null): number | null => (v == null ? null : Number(v));

export const mapLegacyCustomer = (r: CustomerDb): LegacyCustomerRow => ({
  id: r.id,
  sourceKey: r.source_key,
  position: r.source_position,
  name: r.display_name,
  email: r.email_normalized,
  status: r.status,
  statusOriginal: r.status_original,
  totalCents: num(r.total_displayed_cents),
  sourceRef: r.source_ref,
  authLink: r.auth_link,
  updatedAt: r.updated_at,
});
export const mapLegacyOrder = (r: OrderDb): LegacyOrderRow => ({
  id: r.id,
  sourceKey: r.source_key,
  orderNumber: r.order_number,
  status: r.status_original,
  payment: r.payment_original,
  method: r.payment_method,
  totalCents: Number(r.total_cents),
  environment: r.environment,
  orderedAt: r.ordered_at,
  orderedAtOriginal: r.ordered_at_original,
  customerEmail: r.customer_email_normalized,
  linkProof: r.email_link_proof,
});

export function legacyCustomersCsv(rows: LegacyCustomerRow[]): string {
  const head = csvRow([
    "posicao",
    "nome",
    "email",
    "situacao",
    "total_exibido_reais",
    "origem",
    "vinculo_auth",
  ]);
  return [
    head,
    ...rows.map((r) =>
      csvRow([
        r.position ?? "",
        r.name,
        r.email ?? "",
        r.statusOriginal || r.status,
        r.totalCents == null ? "" : (r.totalCents / 100).toFixed(2),
        r.sourceRef ?? "",
        r.authLink,
      ]),
    ),
  ].join("\n");
}
export function legacyOrdersCsv(rows: LegacyOrderRow[]): string {
  const head = csvRow([
    "pedido",
    "situacao",
    "pagamento",
    "metodo",
    "total_reais",
    "ambiente",
    "data_original",
    "data_iso",
    "comprador_email",
    "prova_vinculo",
  ]);
  return [
    head,
    ...rows.map((r) =>
      csvRow([
        r.orderNumber,
        r.status,
        r.payment,
        r.method,
        (r.totalCents / 100).toFixed(2),
        r.environment,
        r.orderedAtOriginal,
        r.orderedAt ?? "",
        r.customerEmail ?? "",
        r.linkProof ?? "",
      ]),
    ),
  ].join("\n");
}

/* ---- Histórico recuperado: detalhes de pedidos, chamados e carteira (somente leitura) ---- */

export const LEGACY_TICKET_STATUS_LABEL: Record<string, string> = {
  Aberto: "Aberto",
  "Em análise": "Em análise",
  "Aguardando cliente": "Aguardando cliente",
  Fechado: "Fechado",
};

export const LEGACY_WALLET_ENTRY_LABEL: Record<string, string> = {
  purchase: "Compra",
  topup: "Recarga",
  refund: "Reembolso",
  adjustment: "Ajuste",
  bonus: "Bônus",
};

export type LegacyOrderDetail = {
  customerName: string | null;
  itemsText: string | null;
  deliveryRecorded: boolean;
  deliveredAtOriginal: string | null;
  currentStatus: string | null;
  currentPayment: string | null;
};
type OrderDetailDb = {
  customer_name: string | null;
  items_text: string | null;
  delivery_recorded: boolean;
  delivered_at_original: string | null;
  status_original: string | null;
  payment_original: string | null;
};
export const mapLegacyOrderDetail = (r: OrderDetailDb): LegacyOrderDetail => ({
  customerName: r.customer_name,
  itemsText: r.items_text,
  deliveryRecorded: Boolean(r.delivery_recorded),
  deliveredAtOriginal: r.delivered_at_original,
  currentStatus: r.status_original,
  currentPayment: r.payment_original,
});

export type LegacySupportTicketRow = {
  ticketNumber: number;
  status: string;
  subject: string;
  customerName: string | null;
  customerEmail: string | null;
  openedAtOriginal: string;
  messageCount: number;
};
type SupportTicketDb = {
  ticket_number: number | string;
  status_original: string;
  subject: string;
  customer_name: string | null;
  customer_email_normalized: string | null;
  opened_at_original: string | null;
  message_count: number | string;
};
export const mapLegacySupportTicket = (r: SupportTicketDb): LegacySupportTicketRow => ({
  ticketNumber: Number(r.ticket_number),
  status: r.status_original,
  subject: r.subject,
  customerName: r.customer_name,
  customerEmail: r.customer_email_normalized,
  openedAtOriginal: r.opened_at_original ?? "",
  messageCount: Number(r.message_count),
});

export type LegacySupportMessageRow = {
  position: number;
  author: string;
  sentAtOriginal: string;
  body: string;
};
type SupportMessageDb = {
  position: number | string;
  author_original: string;
  sent_at_original: string | null;
  body: string | null;
};
export const mapLegacySupportMessage = (r: SupportMessageDb): LegacySupportMessageRow => ({
  position: Number(r.position),
  author: r.author_original,
  sentAtOriginal: r.sent_at_original ?? "",
  body: r.body ?? "",
});

export type LegacyWalletMovementRow = {
  id: string;
  occurredAt: string | null;
  entryType: string;
  realCents: number;
  promoCents: number;
  description: string;
  environment: string | null;
  linkedOrderNumber: string | null;
  linkedEmail: string | null;
  linkEvidence: string | null;
};
type WalletMovementDb = {
  id: string;
  occurred_at: string | null;
  entry_type: string;
  real_cents: number | string;
  promo_cents: number | string;
  description: string | null;
  environment: string | null;
  linked_order_number: string | null;
  linked_email_normalized: string | null;
  link_evidence: string | null;
};
export const mapLegacyWalletMovement = (r: WalletMovementDb): LegacyWalletMovementRow => ({
  id: r.id,
  occurredAt: r.occurred_at,
  entryType: r.entry_type,
  realCents: Number(r.real_cents),
  promoCents: Number(r.promo_cents),
  description: r.description ?? "",
  environment: r.environment,
  linkedOrderNumber: r.linked_order_number,
  linkedEmail: r.linked_email_normalized,
  linkEvidence: r.link_evidence,
});
