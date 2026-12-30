/**
 * Classificação de exclusão de produtos (Admin → Produtos).
 * Regras do dono:
 * - Sem vínculos: exclusão definitiva.
 * - Lotes/unidades SEM histórico de reserva, venda ou entrega: removíveis junto, só após confirmação explícita.
 * - Com pedidos, reservas, vendas ou entregas já encerrados (decisão do dono, 23/out): podem ser apagados
 *   após confirmação extra. Pedidos e pagamentos ficam intactos (guardam nome e valores próprios) e só perdem
 *   o vínculo com o produto; as entregas mantêm a cópia dos dados para o comprador.
 * - Só bloqueia o que ainda está em andamento: reserva ativa ou entrega pendente (status "archive_only").
 */
export type DeletionCounts = {
  orders: number;
  deliveries: number;
  reservations: number;
  soldUnits: number;
  orderMovements: number;
  units: number;
  batches: number;
  movements: number;
  images: number;
  favorites: number;
  couponRules: number;
  formats: number;
  activeReservations?: number;
  pendingDeliveries?: number;
  realOrders?: number;
};

export type DeletionStatus = "clean" | "dependents" | "history" | "archive_only";

export function classifyDeletion(c: DeletionCounts): { status: DeletionStatus; reasons: string[] } {
  const blockers: string[] = [];
  if ((c.activeReservations ?? 0) > 0)
    blockers.push(
      `${c.activeReservations} reserva(s) em andamento para pedido aguardando pagamento`,
    );
  if ((c.pendingDeliveries ?? 0) > 0)
    blockers.push(`${c.pendingDeliveries} entrega(s) ainda não concluída(s)`);
  if (blockers.length > 0) return { status: "archive_only", reasons: blockers };
  const reasons: string[] = [];
  if (c.orders > 0)
    reasons.push(
      `${c.orders} pedido(s) vinculado(s)${(c.realOrders ?? 0) > 0 ? `, dos quais ${c.realOrders} de produção pago(s)` : ""}`,
    );
  if (c.deliveries > 0) reasons.push(`${c.deliveries} entrega(s) registrada(s)`);
  if (c.reservations > 0) reasons.push(`${c.reservations} reserva(s) no histórico`);
  if (c.soldUnits > 0) reasons.push(`${c.soldUnits} unidade(s) vendida(s) ou entregue(s)`);
  if (c.orderMovements > 0)
    reasons.push(`${c.orderMovements} movimentação(ões) de estoque ligada(s) a pedidos`);
  if (reasons.length > 0) return { status: "history", reasons };
  if (c.units > 0 || c.batches > 0 || c.movements > 0) {
    return {
      status: "dependents",
      reasons: [
        "Lotes/unidades sem histórico de reserva, venda ou entrega — podem ser removidos junto após confirmação.",
      ],
    };
  }
  return { status: "clean", reasons: [] };
}

/** Vínculos removidos junto automaticamente pelo banco na exclusão definitiva — sempre listados na prévia. */
export function cascadedLabels(c: DeletionCounts): string[] {
  const out: string[] = [];
  if (c.images > 0) out.push(`${c.images} imagem(ns)`);
  if (c.favorites > 0) out.push(`${c.favorites} favorito(s) de clientes`);
  if (c.couponRules > 0) out.push(`${c.couponRules} regra(s) de cupom`);
  if (c.formats > 0) out.push(`${c.formats} formato(s) de unidades`);
  return out;
}

/** Vínculos de estoque que entram na remoção conjunta confirmada. */
export function dependentLabels(c: DeletionCounts): string[] {
  const out: string[] = [];
  if (c.batches > 0) out.push(`${c.batches} lote(s)`);
  if (c.units > 0) out.push(`${c.units} unidade(s)`);
  if (c.movements > 0) out.push(`${c.movements} movimentação(ões) de estoque`);
  return out;
}
