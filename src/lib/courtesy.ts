/**
 * Pedido de brinde (cortesia da equipe): marcado em orders.benefit_snapshot com courtesy=true.
 * O motivo é obrigatório na exibição — sem motivo gravado, mostra um texto padrão de cortesia.
 */
export type CourtesyInfo = { reason: string; forOrder: number | null };

export const COURTESY_DEFAULT_REASON = "Cortesia da equipe Franco Contingência";

export function courtesyOf(snapshot: unknown): CourtesyInfo | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  const s = snapshot as Record<string, unknown>;
  if (s["courtesy"] !== true) return null;
  const raw = typeof s["reason"] === "string" ? s["reason"].trim() : "";
  const n = Number(s["courtesy_for_order"]);
  return {
    reason: raw || COURTESY_DEFAULT_REASON,
    forOrder: Number.isInteger(n) && n > 0 ? n : null,
  };
}
