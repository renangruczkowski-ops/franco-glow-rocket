/**
 * Leituras administrativas: falha de consulta vira erro explícito,
 * nunca lista vazia silenciosa (que pareceria "sem dados").
 */

/** Lista: erro de consulta lança; ausência de linhas continua sendo lista vazia legítima. */
export function unwrapList<T>(result: { data: T[] | null; error: unknown }, what: string): T[] {
  if (result.error) throw new Error(`Não foi possível carregar ${what}.`);
  return result.data ?? [];
}

/** Registro opcional: erro de consulta lança; só retorna null quando a consulta funcionou e não achou. */
export function unwrapMaybe<T>(result: { data: T | null; error: unknown }, what: string): T | null {
  if (result.error) throw new Error(`Não foi possível carregar ${what}.`);
  return result.data ?? null;
}
