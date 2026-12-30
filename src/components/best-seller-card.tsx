import { useProductDetailsPreview } from "@/lib/product-details-preview";
import { Link } from "@tanstack/react-router";
import { Check, Flame, MessageCircle, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FavoriteButton } from "@/components/favorite-button";
import { type Product } from "@/lib/catalog";
import { InstagramPageBadge, ProductPrice } from "@/components/product-price";
import { hasProductPricePreview } from "@/lib/product-price-preview";
import {
  WHATSAPP_ORDER_NOTE,
  displayStock,
  isWhatsappOrder,
  shouldHideMtoLabel,
  whatsappOrderUrl,
} from "@/lib/quantity-discounts";
import { useSiteLinks } from "@/lib/site-config";
import { FlashOfferTag, ProductOfferBadge, isFlashOffer } from "@/components/product-offer-flag";
import {
  bestSellerPillLabels,
  cardSummary,
  productKind,
  productPlatformLabel,
} from "@/lib/product-display";
import { platformVisual } from "@/components/platform-marks";
import { AssetLogo, BusinessManagerMark } from "@/components/assets/asset-logos";
import { useViewAsUserId } from "@/lib/view-mode";
import { VIEW_READ_ONLY } from "@/lib/storefront-view-policy";

/** Card premium usado na seção e na página de Mais vendidos. Em telas estreitas (dois por linha) tudo encolhe sem estourar o card. `compact` é opt-in (usado só na prévia do Notion): altura fixa para título e descrição e preço sempre numa linha. */
export function BestSellerCard({
  product,
  onAdd,
  curated,
  first = false,
  showHighlight = true,
  compact = false,
}: {
  product: Product;
  onAdd: (product: Product) => void;
  curated: boolean;
  first?: boolean;
  showHighlight?: boolean;
  compact?: boolean;
}) {
  const viewAs = useViewAsUserId();
  const details = useProductDetailsPreview(product);
  const stock = displayStock(product.id, product.stock);
  const top = product.top != null;
  const offer = hasProductPricePreview(product);
  /** Pacotes em Oferta Relâmpago são novos: sem selo "Mais vendido/Destaque · Top" (a posição na lista continua). */
  const flash = isFlashOffer(product);
  const links = useSiteLinks();
  const waOrder = isWhatsappOrder(product.id);
  const pills = bestSellerPillLabels({ curated, showHighlight, top: product.top, first });
  const pillFull = flash ? null : pills.full;
  const pillShort = flash ? null : pills.short;
  const kind = productKind(product);
  const visual = platformVisual(product.category);
  /** BM é sempre o Direcionador de Negócios, mesmo dentro da categoria "Facebook BM". */
  const Mark = kind === "bm" ? BusinessManagerMark : visual.mark;

  return (
    <article
      className={`group relative flex min-w-0 flex-col rounded-xl border bg-surface p-4 transition-all duration-300 hover:-translate-y-0.5 hover:bg-surface-hover sm:p-5 ${offer ? "border-warning/45" : top ? "border-warning/45 shadow-[0_0_40px_-28px_var(--warning)]" : "border-border hover:border-primary/45"}`}
    >
      <FlashOfferTag product={product} />
      <div className="flex h-14 min-w-0 items-start justify-between gap-2 sm:h-16">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          {(pillFull || pillShort) && (
            <span
              className={`inline-flex min-w-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold sm:px-2.5 sm:py-1 sm:text-[11px] ${top ? "bg-warning/15 text-warning" : "bg-primary/10 text-brand-light"}`}
            >
              <Flame className="size-3 shrink-0 fill-warning" />
              {pillFull && <span className="hidden min-w-0 truncate sm:inline">{pillFull}</span>}
              {pillShort && <span className="min-w-0 truncate sm:hidden">{pillShort}</span>}
            </span>
          )}

          {offer && (
            <ProductOfferBadge className="px-2 py-0.5 text-[10px] sm:px-2.5 sm:py-1 sm:text-[11px]" />
          )}
        </div>
        <FavoriteButton productId={product.id} className="-mr-2 -mt-2 shrink-0" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mt-4 flex min-w-0 items-center gap-2 sm:mt-5">
          <span className={`grid size-9 shrink-0 place-items-center`}>
            {Mark ? (
              <Mark className={`size-5 ${visual.markClass}`} />
            ) : (
              <AssetLogo category={kind} className="size-5" />
            )}
          </span>
          <p className="min-w-0 truncate text-xs font-semibold uppercase text-muted-foreground">
            {productPlatformLabel(product.platform, product.tag)}
          </p>
        </div>
        <Link
          to="/produto/$id"
          params={{ id: String(product.id) }}
          className="mt-2 block h-24 min-w-0 overflow-hidden break-words font-display text-base font-semibold leading-6 hover:text-brand-light sm:h-[72px] sm:text-lg"
        >
          <span className="line-clamp-4 sm:line-clamp-3">{product.name}</span>
        </Link>
        <div
          className="mt-3 h-[66px] min-w-0 rounded-lg border border-border bg-foreground/5 p-3"
          data-card-summary
        >
          <p className="line-clamp-2 min-w-0 text-xs leading-5 text-muted-foreground">
            {cardSummary(product, details)}
          </p>
        </div>
        <InstagramPageBadge product={product} className="mt-2" />
      </div>
      <div className="mt-4 min-w-0 border-t border-border pt-4 sm:mt-5">
        <div
          className={
            compact
              ? "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2"
              : "flex min-w-0 flex-wrap items-end justify-between gap-x-2 gap-y-1 sm:grid sm:grid-cols-[minmax(0,1fr)_auto]"
          }
        >
          <div className="min-w-0 max-w-full">
            <p className="text-[10px] uppercase text-muted-foreground">A partir de</p>
            <ProductPrice
              product={product}
              className={`mt-1 font-semibold ${compact ? "text-base sm:text-2xl" : "text-xl sm:text-2xl"}`}
            />
            {waOrder && WHATSAPP_ORDER_NOTE[product.id] && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {WHATSAPP_ORDER_NOTE[product.id]}
              </p>
            )}
          </div>
          {waOrder ? null : stock > 0 || !shouldHideMtoLabel(product.id) ? (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold ${stock > 0 ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"} ${compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-1 text-[11px]"}`}
            >
              {stock > 0 ? (
                <>
                  <Check
                    className={`shrink-0 ${compact ? "size-2.5 hidden sm:block" : "size-3"}`}
                  />{" "}
                  {stock} un.
                </>
              ) : (
                "Esgotado"
              )}
            </span>
          ) : null}
        </div>
        {waOrder ? (
          <div className="mt-4 grid min-w-0 gap-2">
            <Button asChild className="h-10 w-full min-w-0 overflow-hidden px-3">
              <a
                href={whatsappOrderUrl(links.whatsapp, product.name)}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="shrink-0" />
                <span className="truncate">Pedir pelo WhatsApp</span>
              </a>
            </Button>
            <Button asChild variant="outline" className="h-10 w-full min-w-0 overflow-hidden px-3">
              <Link to="/produto/$id" params={{ id: String(product.id) }}>
                Ver detalhes
              </Link>
            </Button>
          </div>
        ) : (
          <div className="mt-4 grid min-w-0 gap-2">
            {viewAs ? (
              <Button
                disabled
                title={VIEW_READ_ONLY}
                className="h-10 w-full min-w-0 overflow-hidden px-3"
              >
                Comprar
              </Button>
            ) : (
              <Button asChild className="h-10 w-full min-w-0 overflow-hidden px-3">
                <Link to="/produto/$id" params={{ id: String(product.id) }} className="min-w-0">
                  Comprar
                </Link>
              </Button>
            )}
            <Button
              variant="outline"
              disabled={Boolean(viewAs)}
              title={viewAs ? VIEW_READ_ONLY : undefined}
              className="h-10 w-full min-w-0 overflow-hidden px-3"
              onClick={() => {
                if (!viewAs) onAdd(product);
              }}
              aria-label="Adicionar ao carrinho"
            >
              <ShoppingCart className="shrink-0" />
              <span className="hidden truncate sm:inline">Adicionar ao carrinho</span>
              <span className="truncate sm:hidden">Carrinho</span>
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
