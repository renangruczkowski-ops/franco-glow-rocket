// Código interno da BM no título (ex.: "P22103", "JD13103"), usado para religar
// uma BM da loja desvinculada quando ela volta ao Notion como página nova.
export function extractBmCode(title: string | null | undefined): string | null {
  const head = (String(title ?? "").split(" - ")[0] ?? "").toUpperCase();
  const matches = head.match(/\b[A-Z]{1,6}\d{3,8}\b/g);
  return matches?.[matches.length - 1] ?? null;
}
