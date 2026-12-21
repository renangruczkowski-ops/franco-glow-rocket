/** Valida o parâmetro ?tab= usado pela navegação lateral do Admin. */
export const tabSearch = (search: Record<string, unknown>): { tab?: string | undefined } => ({
  tab: typeof search["tab"] === "string" ? (search["tab"] as string) : undefined,
});
