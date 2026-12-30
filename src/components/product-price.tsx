import { Globe, Instagram, PiggyBank } from "lucide-react";
import { formatPrice, type Product } from "@/lib/catalog";
import { productPricePreview } from "@/lib/product-price-preview";
import { includesInstagramAndPage } from "@/lib/product-display";

export function ProductPrice({ product, className }: { product: Product; className: string }) {
  const price = productPricePreview(product);
  if (price.original !== null) {
    const savings =
      price.displayed < price.original ? formatPrice(price.original - price.displayed) : null;
    return (
      <div className="min-w-0 max-w-full" data-preview-offer={product.id}>
        <p className={`${className} flex flex-wrap items-baseline gap-x-2 text-warning`}>
          <del className="whitespace-nowrap text-lg font-semibold line-through decoration-2 text-muted-foreground">
            {formatPrice(price.original)}
          </del>
          <span className="whitespace-nowrap">{formatPrice(price.displayed)}</span>
        </p>
        {savings && (
          <p className="mt-1">
            <span className="inline-flex items-center gap-1 rounded-md bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
              <PiggyBank className="size-3 shrink-0" aria-hidden="true" />
              Economia de {savings}
            </span>
          </p>
        )}
      </div>
    );
  }
  return (
    <div>
      <p className={`${className} whitespace-nowrap`}>{formatPrice(price.displayed)}</p>
    </div>
  );
}

/** Selo de acompanhamento da BM, visível antes da compra. Só visual. */
export function InstagramPageBadge({
  product,
  className = "",
}: {
  product: Product;
  className?: string;
}) {
  if (!includesInstagramAndPage(product)) return null;
  return (
    <span
      className={`inline-flex max-w-full items-center gap-2 rounded-md bg-brand-light/10 px-2 py-1 text-[11px] font-semibold text-brand-light ${className}`}
    >
      <Instagram className="size-5 shrink-0" aria-hidden="true" />
      <Globe className="-ml-1 size-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0">Acompanha Instagram e página</span>
    </span>
  );
}
