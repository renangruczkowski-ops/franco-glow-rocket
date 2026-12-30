import { useProductDetailsPreview, type ProductDetails } from "@/lib/product-details-preview";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  Boxes,
  Coins,
  MessageCircle,
  Send,
  ShieldCheck,
  ShoppingCart,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FavoriteButton } from "@/components/favorite-button";
import { type Product } from "@/lib/catalog";
import { InstagramPageBadge, ProductPrice } from "@/components/product-price";
import { hasProductPricePreview } from "@/lib/product-price-preview";
import {
  WHATSAPP_ORDER_NOTE,
  displayStock,
  isMadeToOrder,
  isWhatsappOrder,
  shouldHideMtoLabel,
  whatsappOrderUrl,
} from "@/lib/quantity-discounts";
import { useSiteLinks } from "@/lib/site-config";
import { FlashOfferTag, ProductOfferFlag } from "@/components/product-offer-flag";
import { AssetLogo } from "@/components/assets/asset-logos";
import { platformVisual } from "@/components/platform-marks";
import type { AssetCategory } from "@/lib/assets.functions";
import { cardSummary, productKind } from "@/lib/product-display";
import { useViewAsUserId } from "@/lib/view-mode";
import { VIEW_READ_ONLY } from "@/lib/storefront-view-policy";

const NA = "Não informado";
type Feature = { icon: LucideIcon; label: string; value: string };

function features(kind: AssetCategory, d: ProductDetails, p: Product): Feature[] {
  const verified = d.verified == null ? NA : d.verified ? "Sim" : "Não";
  const base: Feature[] = [
    {
      icon: Boxes,
      label: "Estoque",
      value:
        displayStock(p.id, p.stock) > 0
          ? `${displayStock(p.id, p.stock)} un.`
          : shouldHideMtoLabel(p.id)
            ? "Disponível"
            : "Indisponível",
    },
  ];
  if (kind === "bm")
    return [
      { icon: Coins, label: "Gastos", value: d.spend || NA },
      { icon: BadgeCheck, label: "Conta verificada", value: verified },
      { icon: Send, label: "Disparos", value: d.dispatches || NA },
      { icon: ShieldCheck, label: "Verificações", value: d.verifications || NA },
      ...base,
    ];
  if (kind === "perfil" || kind === "google" || kind === "tiktok")
    return [
      { icon: BadgeCheck, label: "Conta verificada", value: verified },
      { icon: ShieldCheck, label: "Verificações", value: d.verifications || NA },
      ...base,
    ];
  return [{ icon: ShieldCheck, label: "Verificações", value: d.verifications || NA }, ...base];
}

export function ProductCard({
  product,
  onAdd,
  compact = false,
}: {
  product: Product;
  onAdd: (product: Product) => void;
  compact?: boolean;
}) {
  const viewAs = useViewAsUserId();
  const details = useProductDetailsPreview(product);
  const offer = hasProductPricePreview(product);
  const kind = productKind(product);
  const visual = platformVisual(product.category);
  const AutomationMark =
    product.category === "ferramentas-automacao" || product.category === "ferramentas"
      ? visual.mark
      : null;
  const items = features(kind, details, product);
  const desc = cardSummary(product, details);
  const links = useSiteLinks();
  const waOrder = isWhatsappOrder(product.id);
  return (
    <article
      className={`pcx-card group relative flex flex-col rounded-2xl border bg-surface p-4 sm:p-5 ${offer ? "border-warning/50" : "border-border"}`}
    >
      <FlashOfferTag product={product} />
      <ProductOfferFlag
        product={product}
        className="-mx-4 -mt-4 mb-4 px-4 pt-2 sm:-mx-5 sm:-mt-5 sm:px-5"
      />
      <div className="flex h-[76px] items-start gap-3">
        <span className="pcx-logo grid size-14 shrink-0 place-items-center rounded-xl border border-border bg-background-secondary">
          {AutomationMark ? (
            <AutomationMark className={`size-8 ${visual.markClass}`} aria-hidden="true" />
          ) : (
            <AssetLogo category={kind} className="size-8" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-light">
            {product.tag}
          </p>
          <Link
            to="/produto/$id"
            params={{ id: String(product.id) }}
            className={`mt-0.5 line-clamp-2 break-words font-display font-bold uppercase leading-snug hover:text-brand-light ${compact ? "text-sm" : "text-[15px]"}`}
          >
            {product.name}
          </Link>
        </div>
        <FavoriteButton productId={product.id} className="-mr-1 -mt-1 shrink-0" />
      </div>
      <p
        className="mt-3 h-10 line-clamp-2 text-xs leading-5 text-muted-foreground"
        data-card-summary
      >
        {desc}
      </p>
      <InstagramPageBadge product={product} className="mt-2 self-start" />
      <dl className="mt-3 grid flex-1 grid-cols-2 content-start gap-2">
        {items.map((f) => (
          <div
            key={f.label}
            className="pcx-feat min-w-0 rounded-lg border border-transparent px-2 py-1.5"
          >
            <dt className="flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
              <f.icon className="size-3.5 shrink-0 text-brand-light" aria-hidden="true" />
              <span className="truncate">{f.label}</span>
            </dt>
            <dd
              className={`mt-0.5 truncate text-[13px] font-semibold ${f.value === NA ? "text-muted-foreground" : "text-foreground"}`}
              title={f.value}
            >
              {f.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-4">
        {!offer && <p className="text-[10px] uppercase text-muted-foreground">A partir de</p>}
        <ProductPrice product={product} className="text-2xl font-bold" />
        {waOrder && WHATSAPP_ORDER_NOTE[product.id] && (
          <p className="mt-1 text-xs text-muted-foreground">{WHATSAPP_ORDER_NOTE[product.id]}</p>
        )}
        {waOrder ? (
          <Button
            asChild
            className="pcx-cta mt-3 h-11 w-full bg-gradient-to-r from-primary to-brand-light font-semibold"
          >
            <a
              href={whatsappOrderUrl(links.whatsapp, product.name)}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle /> Pedir pelo WhatsApp
            </a>
          </Button>
        ) : (
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            {viewAs ? (
              <Button disabled title={VIEW_READ_ONLY} className="pcx-cta h-11 w-full font-semibold">
                Comprar <ArrowRight className="pcx-arrow" />
              </Button>
            ) : (
              <Button
                asChild
                className="pcx-cta h-11 w-full bg-gradient-to-r from-primary to-brand-light font-semibold"
              >
                <Link to="/produto/$id" params={{ id: String(product.id) }}>
                  Comprar <ArrowRight className="pcx-arrow" />
                </Link>
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              className="pcx-add size-11"
              aria-label="Adicionar ao carrinho"
              title={viewAs ? VIEW_READ_ONLY : "Adicionar ao carrinho"}
              disabled={Boolean(viewAs) || (product.stock <= 0 && !isMadeToOrder(product.id))}
              data-track="card:adicionar"
              data-track-event="add_to_cart_click"
              data-track-type="product"
              data-track-id={String(product.id)}
              onClick={() => {
                if (!viewAs) onAdd(product);
              }}
            >
              <ShoppingCart />
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
