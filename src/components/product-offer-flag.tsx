import { type Product } from "@/lib/catalog";
import { Zap } from "lucide-react";
import { hasProductPricePreview } from "@/lib/product-price-preview";

/** Selo avulso "Promoção" para colocar na mesma fileira de outros rótulos do card. Só visual. */
export function ProductOfferBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`promo-flash inline-flex shrink-0 items-center rounded-md border border-warning/60 bg-warning px-2.5 py-1 font-display text-[11px] font-extrabold uppercase text-background ${className}`}
      data-preview-offer
    >
      <span className="relative z-10">Promoção</span>
    </span>
  );
}

/**
 * Rótulo de promoção no canto superior do card ou do painel de compra.
 * Só visual: nunca altera preço, carrinho, checkout ou banco de dados.
 */
export function ProductOfferFlag({
  product,
  className = "",
}: {
  product: Product;
  className?: string;
}) {
  if (!hasProductPricePreview(product)) return null;
  return (
    <div className={`flex items-center justify-end ${className}`} data-preview-offer={product.id}>
      <ProductOfferBadge className="px-3 py-1.5 text-xs" />
    </div>
  );
}

export const isFlashOffer = (product: Pick<Product, "tag">) =>
  /oferta\s+rel[aâ]mpago/i.test(product.tag ?? "");

/** Etiqueta verde sobreposta, saindo do topo do card, para produtos marcados "Oferta Relâmpago". Animada (brilho, pulso e raio piscando); parada com movimento reduzido. Só visual. */
export function FlashOfferTag({ product }: { product: Product }) {
  if (!isFlashOffer(product)) return null;
  return (
    <span className="flash-offer-tag pointer-events-none absolute left-4 top-0 z-10 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-full px-3 py-1.5 font-display text-[11px] font-black uppercase tracking-wide text-background sm:left-5 sm:text-xs">
      <Zap className="flash-offer-bolt relative z-10 size-3.5 fill-current" aria-hidden="true" />
      <span className="relative z-10">Oferta relâmpago</span>
    </span>
  );
}
