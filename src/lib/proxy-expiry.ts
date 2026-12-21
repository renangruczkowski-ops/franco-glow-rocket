/**
 * Regra de vencimento automático dos pedidos de Proxy (rotina por minuto).
 * Só vale para pedidos criados a partir do corte: pedidos antigos ficam para a
 * limpeza autorizada separadamente pelo dono (histórico preservado).
 */
export const PROXY_EXPIRY_CUTOFF = "2026-10-21T17:45:00Z";
export const PROXY_NO_PIX_SECONDS = 180;

export type ProxyExpiryCandidate = {
  status: string;
  created_at: string;
  /** Estado do registro de entrega; null quando o pedido nunca gerou PIX. */
  fulfillmentState: string | null;
};

/** Pedido sem PIX: cancela só se aguardando pagamento, sem entrega, após o corte e passados 3 min. */
export function shouldCancelNoPixOrder(c: ProxyExpiryCandidate, now = Date.now()): boolean {
  if (c.status !== "awaiting_payment") return false;
  if (c.fulfillmentState !== null) return false; // tem PIX/entrega: segue a conferência no banco
  const created = Date.parse(c.created_at);
  if (!Number.isFinite(created)) return false;
  if (created < Date.parse(PROXY_EXPIRY_CUTOFF)) return false;
  return now - created > PROXY_NO_PIX_SECONDS * 1000;
}

/** Pedido com PIX entra na conferência automática só se criado após o corte. */
export function isAfterExpiryCutoff(createdAt: string | null | undefined): boolean {
  const t = Date.parse(String(createdAt ?? ""));
  return Number.isFinite(t) && t >= Date.parse(PROXY_EXPIRY_CUTOFF);
}
