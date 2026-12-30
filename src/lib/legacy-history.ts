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
