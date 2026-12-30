/** Lê todas as páginas (o serviço de dados devolve no máximo 1.000 linhas por pedido). Falha em qualquer página vira erro — nunca resultado parcial. */
export const READ_PAGE = 1000;
export const LEDGER_PAGE = 200;

export async function readAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  failMessage: string,
  maxRows = 1_000_000,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; from < maxRows; from += READ_PAGE) {
    const { data, error } = await fetchPage(from, from + READ_PAGE - 1);
    if (error) throw new Error(failMessage);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < READ_PAGE) return all;
  }
  throw new Error(failMessage);
}

/** Faixa de linhas de uma página do extrato (página começa em 1). */
export function ledgerRange(page: number) {
  const from = (Math.max(1, page) - 1) * LEDGER_PAGE;
  return { from, to: from + LEDGER_PAGE - 1 };
}
