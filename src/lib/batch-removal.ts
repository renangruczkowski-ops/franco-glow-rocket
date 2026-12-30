/**
 * Regra de exclusão de lote inteiro (Admin → Estoque / Controle interno).
 * Decisão do dono (23/out): lotes com histórico (unidades vendidas, reservas
 * encerradas, entregas feitas) PODEM ser apagados após confirmação extra.
 * Pedidos e pagamentos ficam intactos e os dados já entregues continuam
 * visíveis para o comprador (a entrega guarda a própria cópia).
 * Só bloqueia o que ainda está em andamento: reserva ativa ou entrega pendente.
 */
export type BatchRemovalCounts = {
  units: number;
  historyUnits: number;
  reservations: number;
  activeReservations: number;
  deliveries: number;
  pendingDeliveries: number;
  orders: number;
  realOrders: number;
};

const FINAL_RESERVATION = new Set(["consumed", "expired", "released", "cancelled"]);
export const isFinalReservation = (status: string | null | undefined) =>
  FINAL_RESERVATION.has(String(status ?? ""));

export function classifyBatchRemoval(c: BatchRemovalCounts) {
  const blockers: string[] = [];
  if (c.activeReservations > 0)
    blockers.push(
      `${c.activeReservations} reserva(s) em andamento para pedido aguardando pagamento`,
    );
  if (c.pendingDeliveries > 0)
    blockers.push(`${c.pendingDeliveries} entrega(s) ainda não concluída(s)`);
  const history: string[] = [];
  if (c.historyUnits > 0)
    history.push(`${c.historyUnits} unidade(s) vendida(s), reservada(s) ou desativada(s)`);
  if (c.reservations > 0) history.push(`${c.reservations} reserva(s) no histórico`);
  if (c.deliveries > 0) history.push(`${c.deliveries} entrega(s) registrada(s)`);
  if (c.orders > 0)
    history.push(
      `${c.orders} pedido(s) ligado(s)${c.realOrders > 0 ? `, dos quais ${c.realOrders} de produção pago(s) sem marca de teste` : ""}`,
    );
  return { removable: blockers.length === 0, blockers, hasHistory: history.length > 0, history };
}
