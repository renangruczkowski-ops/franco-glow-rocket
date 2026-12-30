import { z } from "zod";

export const CLONEZIN_PRODUCT_ID = 49250;
export const CLONEZIN_PRICE_CENTS = 199;
export const CLONEZIN_SKU = "clonezin-49250";

const supplierProduct = z.object({
  id: z.literal(CLONEZIN_PRODUCT_ID),
  name: z.string().trim().min(1).max(140),
  amount: z.number().int().nonnegative(),
  min: z.number().int().positive(),
  max: z.number().int().positive(),
});

/** Projection only: supplier cost, tokens and arbitrary descriptions never leave the server. */
export function parseClonezinProduct(value: unknown) {
  const result = z
    .object({ status: z.literal("success"), product: z.array(supplierProduct).length(1) })
    .safeParse(value);
  if (!result.success) throw new Error("Resposta de produto inválida do Clonezin.");
  const product = result.data.product[0];
  if (!product || product.max < product.min)
    throw new Error("Limites de produto inválidos do Clonezin.");
  return {
    externalId: product.id,
    name: product.name,
    available: product.amount,
    min: product.min,
    max: product.max,
    priceCents: CLONEZIN_PRICE_CENTS,
  };
}

export function clonezinCatalogDraft(name: string) {
  return {
    name,
    description:
      "Instagram IT2 com 2FA. Formato informado pelo fornecedor: ID | senha | 2FA | cookie.",
    category: "Instagram",
    platform: "Instagram",
    sku: CLONEZIN_SKU,
    priceCents: CLONEZIN_PRICE_CENTS,
    stock: 0,
    pointsPerUnit: 0,
    active: false,
    visible: false,
    sourceType: "api" as const,
    deliveryType: "api" as const,
  };
}

/** Strict validation of the advertised four-field format; never infer missing fields. */
export function validateClonezinUnits(value: unknown, quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error("Quantidade inválida.");
  const result = z
    .object({
      status: z.literal("success"),
      trans_id: z.string().trim().min(1).max(160),
      data: z.array(z.string().min(1)),
    })
    .safeParse(value);
  if (!result.success || result.data.data.length !== quantity)
    throw new Error("Entrega incompleta do Clonezin; revisão necessária.");
  const units = result.data.data;
  const ids = new Set<string>();
  for (const unit of units) {
    const fields = unit.split("|");
    const id = fields[0]?.trim();
    if (fields.length !== 4 || fields.some((field) => !field.trim()) || !id || ids.has(id)) {
      throw new Error("Formato de entrega inválido do Clonezin; revisão necessária.");
    }
    ids.add(id);
  }
  return { transactionId: result.data.trans_id, units: [...units] };
}
