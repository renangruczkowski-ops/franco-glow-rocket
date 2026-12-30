import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Only objects uploaded by this application in its own private bucket qualify. */
export function productImagePath(value: string, storageUrl: string): string | null {
  try {
    const url = new URL(value);
    if (url.origin !== new URL(storageUrl).origin) return null;
    const match =
      /^\/storage\/v1\/object\/sign\/product-images\/(products\/[a-f0-9-]{36}\.(?:jpg|png|webp))$/.exec(
        url.pathname,
      );
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function removedImagePaths(before: unknown, after: unknown, origin: string): string[] {
  const paths = (value: unknown) =>
    Array.isArray(value)
      ? value
          .filter((v): v is string => typeof v === "string")
          .map((v) => productImagePath(v, origin))
          .filter((v): v is string => v !== null)
      : [];
  const kept = new Set(paths(after));
  return [...new Set(paths(before))].filter((path) => !kept.has(path));
}

/** Fail closed: if revocation fails, the caller must not report a successful removal.
 * Shared files must be removed from the other galleries first, never deleted silently.
 */
export async function revokeRemovedProductImages(
  db: SupabaseClient<Database>,
  productId: number,
  before: unknown,
  after: unknown,
  storageUrl: string,
) {
  if (!storageUrl) throw new Error("Armazenamento indisponível; remoção de fotos interrompida.");
  const removed = removedImagePaths(before, after, storageUrl);
  if (!removed.length) return;
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from("products")
      .select("id,gallery")
      .neq("id", productId)
      .range(offset, offset + 499);
    if (error)
      throw new Error("Não foi possível conferir as fotos compartilhadas; remoção interrompida.");
    if (
      (data ?? []).some((row) =>
        removedImagePaths(row.gallery, [], storageUrl).some((path) => removed.includes(path)),
      )
    )
      throw new Error(
        "Foto compartilhada com outro produto. Retire o vínculo desse produto antes de remover a foto.",
      );
    if ((data?.length ?? 0) < 500) break;
  }
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from("product_images")
      .select("url")
      .neq("product_id", productId)
      .range(offset, offset + 499);
    if (error)
      throw new Error("Não foi possível conferir os vínculos das fotos; remoção interrompida.");
    if (
      (data ?? []).some((row) => {
        const path = productImagePath(row.url, storageUrl);
        return path !== null && removed.includes(path);
      })
    )
      throw new Error("Foto compartilhada com outro produto; remoção interrompida.");
    if ((data?.length ?? 0) < 500) break;
  }
  const { error } = await db.storage.from("product-images").remove(removed);
  if (error)
    throw new Error(
      "Não foi possível revogar a foto no armazenamento; tente novamente antes de remover.",
    );
}
