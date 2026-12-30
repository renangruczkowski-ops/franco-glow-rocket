import { featured, findProduct, isFlashOfferTag, type Product } from "@/lib/catalog";

/** Somente Tops salvos manualmente; a posição na vitrine nunca atribui um Top. */
export function selectBestSellers(products: Product[], raw: string, limit: number) {
  const ids = [
    ...new Set(
      raw
        .split(",")
        .map((part) => Number(part.trim()))
        .filter((id) => Number.isFinite(id) && id > 0),
    ),
  ];
  const curated = ids
    .map((id) => findProduct(products, id))
    .filter((p): p is Product => p !== undefined && p.available);
  const ordered = [
    ...curated,
    ...featured(
      products.filter((p) => !curated.includes(p)),
      products.length,
    ),
  ];
  const items = [...ordered]
    .sort(
      (a, b) =>
        Number(isFlashOfferTag(b)) - Number(isFlashOfferTag(a)) ||
        (a.top ?? 11) - (b.top ?? 11) ||
        Number(b.id === 279) - Number(a.id === 279),
    )
    .slice(0, limit);
  return { items, configured: curated.length > 0 };
}
