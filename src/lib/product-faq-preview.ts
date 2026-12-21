import type { Product } from "@/lib/catalog";

export interface ProductFaqItem {
  question: string;
  answer: string;
}

/** Perguntas frequentes cadastradas no próprio produto (vinculadas ao ID). */
export function productFaqPreview(product: Pick<Product, "details">): ProductFaqItem[] {
  return product.details?.faqs ?? [];
}
