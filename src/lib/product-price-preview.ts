import type { Product } from "@/lib/catalog";
import { readViewAsUserId } from "./view-mode";

/** Preço cadastrado prevalece; exemplos locais só no preview. Nunca altera o valor cobrado. */
export function productPricePreview(
  product: Pick<Product, "price"> & { id?: number; originalPrice?: number | null },
) {
  const isDevelopmentPreview =
    !readViewAsUserId() && (import.meta.env.DEV || import.meta.env.MODE === "development");
  const previewOriginal =
    isDevelopmentPreview && product.originalPrice == null
      ? product.id === 213 && product.price === 147
        ? 197
        : product.id === 214 && product.price === 24.9
          ? 39.9
          : null
      : null;
  const candidate = product.originalPrice ?? previewOriginal;
  const original = candidate != null && candidate > product.price ? candidate : null;
  return { original, displayed: product.price };
}

export function hasProductPricePreview(
  product: Pick<Product, "price"> & { id?: number; originalPrice?: number | null },
) {
  return productPricePreview(product).original !== null;
}
