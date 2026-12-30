import { z } from "zod";

/**
 * Descontos por quantidade e venda sob encomenda.
 * Faixas definidas pela dona (27/out/2026):
 *  - API 250 (#213):      10+ R$117,90 · 20+ R$102,90 · 50+ R$75,90 (por unidade)
 *  - Dólar Drop No Limite (#276) e Drop ADS Premium (#216):
 *      10+ R$117,90 · 20+ R$102,90 · 30+ R$97,90 · 50+ R$75,90 · 100+ R$65,90
 * Venda sob encomenda: produtos sem estoque continuam compráveis; entrega é
 * retirada no atendimento (WhatsApp + código do pedido) — nunca mostrar
 * unidades que não existem.
 */
export type QuantityTier = { minQuantity: number; unitPriceCents: number };

const TIERS_MAIOR: QuantityTier[] = [
  { minQuantity: 10, unitPriceCents: 11790 },
  { minQuantity: 20, unitPriceCents: 10290 },
  { minQuantity: 30, unitPriceCents: 9790 },
  { minQuantity: 50, unitPriceCents: 7590 },
  { minQuantity: 100, unitPriceCents: 6590 },
];

export const QUANTITY_TIERS: Record<number, QuantityTier[]> = {
  213: [
    { minQuantity: 10, unitPriceCents: 11790 },
    { minQuantity: 20, unitPriceCents: 10290 },
    { minQuantity: 50, unitPriceCents: 7590 },
  ],
  216: TIERS_MAIOR,
  276: TIERS_MAIOR,
};

/** Produtos que podem ser vendidos sob encomenda (entrega manual no atendimento). */
export const MADE_TO_ORDER_PRODUCT_IDS = new Set<number>([
  216, 222, 275, 276, 277, 280, 281, 284, 285,
]);

// Produtos sob encomenda sem o rótulo "Sob encomenda" na vitrine (dono tem estoque
// próprio; retirada continua pelo WhatsApp e a compra segue liberada).
export const MTO_HIDE_LABEL_PRODUCT_IDS = new Set<number>([
  216, 222, 275, 276, 277, 280, 281, 284, 285,
]);

/** Licenças, mentorias e pacotes próprios (#280 automação, #281 mentoria, #284 pacote 100 BMS 250, #285 pacote 100 Drop Ads):
 *  vendidos por demanda, sem unidades em estoque — a vitrine nunca mostra contagem inventada para eles. */
export const ON_DEMAND_PRODUCT_IDS = new Set<number>([280, 281, 284, 285]);

/** Produtos sem pagamento no site (#286 Disparo Ilimitado, cobrado por mensagem entregue): o cliente pede pelo
 *  WhatsApp do atendimento. Estoque 0 e fora do "sob encomenda" fazem o servidor recusar qualquer checkout. */
export const WHATSAPP_ORDER_PRODUCT_IDS = new Set<number>([286]);
export const WHATSAPP_ORDER_NOTE: Record<number, string> = {
  286: "por mensagem entregue · mínimo 20 mil",
};

export function isWhatsappOrder(productId: number): boolean {
  return WHATSAPP_ORDER_PRODUCT_IDS.has(productId);
}

export function whatsappOrderUrl(base: string, productName: string): string {
  const text = `Olá! Quero fazer um pedido de ${productName
    .replace(/[^\p{L}\p{N} .,:$/-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()}.`;
  return `${base}${base.includes("?") ? "&" : "?"}text=${encodeURIComponent(text)}`;
}

export function isOnDemand(productId: number): boolean {
  return ON_DEMAND_PRODUCT_IDS.has(productId);
}

/** Estoque próprio informado pela dona; não representa unidades importadas para entrega digital. */
export function displayStock(productId: number, digitalStock: number): number {
  if (isOnDemand(productId)) return 0;
  return isMadeToOrder(productId) ? 20 : digitalStock;
}

export function isMadeToOrder(productId: number): boolean {
  return MADE_TO_ORDER_PRODUCT_IDS.has(productId);
}

export function shouldHideMtoLabel(productId: number): boolean {
  return MTO_HIDE_LABEL_PRODUCT_IDS.has(productId);
}

/** Faixas aplicáveis ao produto, já em ordem crescente de quantidade. */
export function tiersFor(productId: number): QuantityTier[] {
  return QUANTITY_TIERS[productId] ?? [];
}

/** Preço por unidade com a melhor faixa atingida; sem faixa, mantém o preço base. */
export function quantityUnitPriceCents(
  productId: number,
  quantity: number,
  basePriceCents: number,
): number {
  const tiers = QUANTITY_TIERS[productId];
  if (!tiers || quantity < 1) return basePriceCents;
  let unit = basePriceCents;
  for (const tier of tiers) if (quantity >= tier.minQuantity) unit = tier.unitPriceCents;
  return unit;
}

/** Maior faixa atingida pela quantidade (null quando nenhuma). */
export function activeTier(productId: number, quantity: number): QuantityTier | null {
  const tiers = QUANTITY_TIERS[productId];
  if (!tiers) return null;
  let found: QuantityTier | null = null;
  for (const tier of tiers) if (quantity >= tier.minQuantity) found = tier;
  return found;
}

/** Percentual de desconto da faixa em relação ao preço base (0 quando sem faixa). */
export function tierDiscountPercent(basePriceCents: number, unitPriceCents: number): number {
  if (basePriceCents <= 0 || unitPriceCents >= basePriceCents) return 0;
  return Math.round(((basePriceCents - unitPriceCents) / basePriceCents) * 100);
}

/** Preço por unidade em reais, para telas do navegador (o catálogo usa reais no cliente). */
export function quantityUnitPriceClient(
  productId: number,
  quantity: number,
  basePriceReais: number,
): number {
  const tier = activeTier(productId, quantity);
  return tier ? tier.unitPriceCents / 100 : basePriceReais;
}

/** Schema compartilhado dos itens do checkout — quantidade agora vai até 1000. */
export const checkoutItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive().max(1000),
});
export const checkoutItemsSchema = z.array(checkoutItemSchema).min(1).max(50);
