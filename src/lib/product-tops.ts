import { z } from "zod";

export const PRODUCT_TOPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const productTopSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
  z.literal(8),
  z.literal(9),
  z.literal(10),
]);
export type ProductTop = z.infer<typeof productTopSchema>;

export function readProductTop(value: unknown): ProductTop | null {
  const parsed = productTopSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
