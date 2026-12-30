import { isMadeToOrder, quantityUnitPriceClient } from "@/lib/quantity-discounts";
import type { Product } from "@/lib/catalog";

export type CartLine = { product: Product; quantity: number };

/** Limite máximo de unidades por produto no carrinho. */
export const MAX_CART_QUANTITY = 1000;

export function clampQuantity(quantity: number, stock?: number, madeToOrder = false): number {
  // Sob encomenda não limita pelo estoque (a entrega é manual no atendimento).
  const max = madeToOrder
    ? MAX_CART_QUANTITY
    : typeof stock === "number" && stock > 0
      ? Math.min(MAX_CART_QUANTITY, stock)
      : MAX_CART_QUANTITY;
  return Math.min(Math.max(1, Math.floor(quantity) || 1), max);
}

/**
 * Total do carrinho em reais. `product.price` já chega do catálogo em reais,
 * então usamos `quantityUnitPriceClient` (também em reais) — usar a variante
 * em centavos inflaria o total em ~100x quando uma faixa de desconto é atingida.
 */
export function cartTotalReais(lines: CartLine[]): number {
  return lines.reduce(
    (sum, line) =>
      sum +
      quantityUnitPriceClient(line.product.id, line.quantity, line.product.price) * line.quantity,
    0,
  );
}

/** Atualiza produto/preço/estoque das linhas e remove itens que saíram da vitrine ou sem estoque. */
export function reconcileCart(lines: CartLine[], byId: Map<number, Product>): CartLine[] {
  const next: CartLine[] = [];
  for (const line of lines) {
    const current = byId.get(line.product.id);
    if (!current || (current.stock <= 0 && !isMadeToOrder(current.id))) continue;
    const quantity = clampQuantity(line.quantity, current.stock, isMadeToOrder(current.id));
    const same =
      current.price === line.product.price &&
      current.stock === line.product.stock &&
      current.name === line.product.name &&
      quantity === line.quantity;
    next.push(same ? line : { product: current, quantity });
  }
  return next;
}
