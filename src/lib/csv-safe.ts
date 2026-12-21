/**
 * Escrita de CSV para download no Admin.
 *
 * Além de escapar aspas, neutraliza conteúdo que aplicativos de planilha
 * interpretam como fórmula (começa com = + - @ ou tabulação): sem isso, um
 * texto gravado por qualquer pessoa pode ser executado quando o arquivo é aberto.
 */
function isFormulaLead(text: string): boolean {
  if (text.length === 0) return false;
  if (/^[=+@]/.test(text)) return true;
  if (/^[\t\r]/.test(text)) return true;
  // "-1,50" é número; "-cmd" é comando.
  if (text.startsWith("-") && !/^-\d/.test(text)) return true;
  return false;
}

export function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (isFormulaLead(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(",");
}
