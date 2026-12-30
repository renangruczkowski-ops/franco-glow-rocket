import { z } from "zod";
import { productDetailsSchema, isEmptyDetails } from "@/lib/product-details-preview";
import { productTopSchema, readProductTop } from "./product-tops";

/** Campos editoriais da vitrine guardados em products.attributes (tag, list, rank). */
export const storefrontMetaSchema = z.object({
  tag: z.string().trim().max(40),
  list: z.array(z.string().trim().min(1).max(60)).max(12),
  rank: z.number().int().min(0).max(100000).nullable(),
  top: productTopSchema.nullable().optional(),
  details: productDetailsSchema.optional(),
});
export type StorefrontMeta = z.infer<typeof storefrontMetaSchema>;

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value) ? { ...(value as Json) } : {};

/** Marca interna de sociedade (estoque de terceiros). Uso apenas no Admin; nunca renderizar na loja. */
export function readPartnership(attributes: unknown): boolean {
  return asObject(attributes)["partnership"] === "sociedade";
}

/** Lê os campos editoriais sem inventar valores. */
export function readStorefrontMeta(attributes: unknown): StorefrontMeta {
  const obj = asObject(attributes);
  return {
    tag: typeof obj["tag"] === "string" ? obj["tag"] : "",
    list: Array.isArray(obj["list"])
      ? obj["list"].filter((x): x is string => typeof x === "string")
      : [],
    rank: typeof obj["rank"] === "number" ? obj["rank"] : null,
    ...(obj["top"] === undefined ? {} : { top: readProductTop(obj["top"]) }),
  };
}

/**
 * Aplica só tag/list/rank sobre o JSON atual, preservando qualquer outra chave.
 * Tag vazia remove a chave (a vitrine volta a mostrar a plataforma); rank null remove a chave.
 * Lista vazia remove a chave (a vitrine volta a derivar da descrição).
 */
export function mergeStorefrontMeta(current: unknown, meta: StorefrontMeta): Json {
  const next = asObject(current);
  if (meta.tag) next["tag"] = meta.tag;
  else delete next["tag"];
  const list = meta.list.map((s) => s.trim()).filter(Boolean);
  if (list.length) next["list"] = list;
  else delete next["list"];
  if (meta.rank != null) next["rank"] = meta.rank;
  else delete next["rank"];
  if (meta.top !== undefined) next["top"] = meta.top;
  if (meta.details) {
    if (isEmptyDetails(meta.details)) delete next["details"];
    else next["details"] = meta.details;
  }
  return next;
}
