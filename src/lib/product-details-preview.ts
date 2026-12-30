import { z } from "zod";
import type { Product } from "@/lib/catalog";
import type { ProductFaqItem } from "@/lib/product-faq-preview";

/**
 * Detalhes e perguntas frequentes reais de cada produto, guardados em
 * products.attributes.details (vinculados ao ID). Campo vazio/null = não exibir.
 */
export type ProductDetails = {
  verified: boolean | null;
  spend: string;
  dispatches: string;
  /** Quais verificações a conta já possui (ex.: BM verificada, 2FA ativo). */
  verifications: string;
  /** Descrição em tópicos (uma linha por item). */
  highlights: string[];
  faqs: ProductFaqItem[];
};

export const emptyDetails: ProductDetails = {
  verified: null,
  spend: "",
  dispatches: "",
  verifications: "",
  highlights: [],
  faqs: [],
};

export const productDetailsSchema = z.object({
  verified: z.boolean().nullable(),
  spend: z.string().trim().max(40),
  dispatches: z.string().trim().max(40),
  verifications: z.string().trim().max(120),
  highlights: z.array(z.string().trim().max(80)).max(12),
  faqs: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(160),
        answer: z.string().trim().min(1).max(1000),
      }),
    )
    .max(20),
});

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Lê os detalhes salvos sem inventar valores. */
export function parseProductDetails(attributes: unknown): ProductDetails {
  const obj =
    attributes && typeof attributes === "object" && !Array.isArray(attributes)
      ? (attributes as Record<string, unknown>)
      : {};
  const d =
    obj["details"] && typeof obj["details"] === "object" && !Array.isArray(obj["details"])
      ? (obj["details"] as Record<string, unknown>)
      : {};
  return {
    verified: typeof d["verified"] === "boolean" ? d["verified"] : null,
    spend: str(d["spend"]),
    dispatches: str(d["dispatches"]),
    verifications: str(d["verifications"]),
    highlights: Array.isArray(d["highlights"])
      ? d["highlights"].filter((x): x is string => typeof x === "string" && x.trim() !== "")
      : [],
    faqs: Array.isArray(d["faqs"])
      ? (d["faqs"] as unknown[]).flatMap((f) => {
          const o = f && typeof f === "object" ? (f as Record<string, unknown>) : {};
          const q = str(o["question"]).trim();
          const a = str(o["answer"]).trim();
          return q && a ? [{ question: q, answer: a }] : [];
        })
      : [],
  };
}

/** Limpa o que vai ser salvo (linhas vazias e perguntas incompletas saem). */
export function cleanDetails(d: ProductDetails): ProductDetails {
  return {
    verified: d.verified,
    spend: d.spend.trim(),
    dispatches: d.dispatches.trim(),
    verifications: d.verifications.trim(),
    highlights: d.highlights.map((h) => h.trim()).filter(Boolean),
    faqs: d.faqs
      .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
      .filter((f) => f.question && f.answer),
  };
}

export function isEmptyDetails(d: ProductDetails) {
  return (
    d.verified == null &&
    !d.spend &&
    !d.dispatches &&
    !d.verifications &&
    d.highlights.length === 0 &&
    d.faqs.length === 0
  );
}

export function useProductDetailsPreview(product: Pick<Product, "details">): ProductDetails {
  return product.details ?? emptyDetails;
}

export function hasAnyDetail(d: ProductDetails) {
  return (
    d.verified != null || !!d.spend.trim() || !!d.dispatches.trim() || !!d.verifications.trim()
  );
}
