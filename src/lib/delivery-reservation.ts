import { isMadeToOrder } from "./quantity-discounts";

/**
 * Decide quais produtos do carrinho precisam de reserva de unidade no momento da compra.
 *
 * Regra: quem tem estoque digital reserva e é entregue automaticamente, inclusive os produtos
 * do grupo "sob encomenda" (ex.: #216 com unidades prontas). Reserva obrigatória para os demais
 * produtos digitais — sem unidade, o pedido é recusado. Só quando faltam unidades é que um
 * produto sob encomenda fica sem reserva e passa a ter entrega manual, na retirada do atendimento.
 */
export function productsNeedingReservation(
  lines: { product_id: number; quantity: number }[],
  digitalProductIds: Set<number>,
  availableUnitsByProduct: Map<number, number>,
): Set<number> {
  const wanted = new Map<number, number>();
  for (const l of lines)
    if (digitalProductIds.has(l.product_id))
      wanted.set(l.product_id, (wanted.get(l.product_id) ?? 0) + l.quantity);
  const needed = new Set<number>();
  for (const [id, quantity] of wanted)
    if (!isMadeToOrder(id) || (availableUnitsByProduct.get(id) ?? 0) >= quantity) needed.add(id);
  return needed;
}
