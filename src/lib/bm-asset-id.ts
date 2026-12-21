/** Linha de BM no formato ID|EMPRESA|LINK...: o 1º campo só é tratado como ID quando é numérico. */
export function bmAssetId(value: string): string | null {
  const first = value.split("|")[0]?.trim() ?? "";
  return /^\d{6,}$/.test(first) ? first : null;
}
