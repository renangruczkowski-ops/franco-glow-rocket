/**
 * Importação ciente de formato: usada SOMENTE para produtos com formato confirmado
 * que defina separador de campos (ex.: BM com ` - ` entre campos). Entre unidades, o padrão é
 * uma linha em branco; o separador legado `###` continua aceito só para textos antigos.
 * Produtos sem essa configuração seguem o fluxo antigo de inventory-blocks.ts.
 * Nunca adivinha campos: a estrutura vem do formato confirmado do produto exato.
 */
export type FormatFieldDef = {
  label: string;
  protected?: boolean;
  required?: boolean;
  kind?: "text" | "link";
};
export type ImportFormat = { separator: string; unitSeparator: string; fields: FormatFieldDef[] };
export type UnitError = { item: number; reason: string };

/** Link válido = URL http(s) completa. Valores não são modificados para "caber" na validação. */
export function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return (u.protocol === "http:" || u.protocol === "https:") && !!u.host;
  } catch {
    return false;
  }
}

const isRequired = (f: FormatFieldDef) => f.required !== false;

/** Valida os campos de UMA unidade já separados. Retorna os problemas (vazio = válida). */
export function validateCells(cells: string[], format: ImportFormat, item: number): UnitError[] {
  const errors: UnitError[] = [];
  if (cells.length !== format.fields.length) {
    errors.push({
      item,
      reason:
        cells.length > format.fields.length
          ? `Unidade ${item}: ${cells.length} campos, mas o formato tem ${format.fields.length}. Há um separador "${format.separator}" dentro de algum valor? Use a grade para cadastrar os campos separadamente.`
          : `Unidade ${item}: faltam campos (${cells.length} de ${format.fields.length}). Campo vazio não desloca os seguintes — corrija a linha.`,
    });
    return errors;
  }
  format.fields.forEach((f, i) => {
    const v = cells[i] ?? "";
    if (isRequired(f) && !v.trim())
      errors.push({
        item,
        reason: `Unidade ${item}: o campo "${f.label}" é obrigatório e está vazio.`,
      });
    if (v.trim() && f.kind === "link" && !isValidHttpUrl(v))
      errors.push({
        item,
        reason: `Unidade ${item}: o campo "${f.label}" precisa ser um link http(s) válido.`,
      });
    if (v.includes(format.separator))
      errors.push({
        item,
        reason: `Unidade ${item}: o campo "${f.label}" contém o separador "${format.separator}". Importação ambígua bloqueada — use a grade para este valor.`,
      });
  });
  return errors;
}

/** IDs repetidos no lote: o primeiro campo do formato é a identificação da unidade. */
export function duplicateIdErrors(
  units: Array<{ cells: string[]; item?: number }>,
  format: ImportFormat,
): UnitError[] {
  const errors: UnitError[] = [];
  const firstField = format.fields[0];
  if (!firstField) return errors;
  const seen = new Map<string, number>();
  units.forEach((u, i) => {
    const id = (u.cells[0] ?? "").trim();
    if (!id) return;
    // Número da unidade como o administrador a vê (linha da grade ou bloco do texto), mesmo quando outra unidade foi recusada antes.
    const n = u.item ?? i + 1;
    const prev = seen.get(id);
    if (prev != null)
      errors.push({
        item: n,
        reason: `Unidade ${n}: ${firstField.label} "${id}" repetido (já está na unidade ${prev}).`,
      });
    else seen.set(id, n);
  });
  return errors;
}

/**
 * Importação por texto no padrão do formato: UMA LINHA EM BRANCO separa uma unidade da
 * próxima (vale para BM, Perfil, Google Ads e qualquer produto com formato confirmado);
 * os campos de cada unidade seguem o separador confirmado daquele produto (ex.: ` - ` ou `|`).
 * Linhas só com espaços/tabulações contam como em branco; quebras Windows/Linux são aceitas;
 * várias linhas em branco seguidas valem como uma separação só; linhas em branco no início
 * ou no fim não geram unidades. Uma quebra de linha simples NÃO separa unidades: unidade com
 * mais de uma linha é ambígua e bloqueia TUDO (use a grade). Compatibilidade: uma linha
 * contendo apenas o separador legado do formato (ex.: `###`) também separa unidades, sem
 * reinterpretar registros históricos.
 */
export function parseFormattedText(
  raw: string,
  format: ImportFormat,
): { units: Array<{ value: string; cells: string[] }>; invalid: UnitError[] } {
  const invalid: UnitError[] = [];
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Array<{ lines: string[]; fromLegacy: boolean }> = [
    { lines: [], fromLegacy: false },
  ];
  for (const line of lines) {
    const t = line.trim();
    if (format.unitSeparator && t === format.unitSeparator) {
      blocks.push({ lines: [], fromLegacy: true });
      continue;
    }
    if (!t) {
      // Linha em branco fecha a unidade atual; brancos seguidos/iniciais/finais não criam unidades.
      if (blocks[blocks.length - 1]!.lines.length) blocks.push({ lines: [], fromLegacy: false });
      continue;
    }
    blocks[blocks.length - 1]!.lines.push(line);
  }
  const units: Array<{ value: string; cells: string[]; item: number }> = [];
  let item = 0;
  for (const block of blocks) {
    if (!block.lines.length) {
      // Bloco vazio só é erro quando vem de separador legado sobrando (ex.: "###" duplicado).
      if (block.fromLegacy)
        invalid.push({
          item: item + 1,
          reason: `Bloco vazio antes da unidade ${item + 1}: remova separadores "${format.unitSeparator}" sobrando.`,
        });
      continue;
    }
    item += 1;
    if (block.lines.length > 1) {
      invalid.push({
        item,
        reason: `Unidade ${item}: ocupa ${block.lines.length} linhas, mas o formato é de uma linha por unidade. Conteúdo ambíguo — use a grade.`,
      });
      continue;
    }
    const value = block.lines[0]!;
    const cells = value.split(format.separator);
    const errs = validateCells(cells, format, item);
    if (errs.length) {
      invalid.push(...errs);
      continue;
    }
    units.push({ value, cells, item });
  }
  invalid.push(...duplicateIdErrors(units, format));
  return { units, invalid };
}

/**
 * Colagem de planilha (tabulação): quando uma linha tem exatamente o número de células do
 * formato confirmado, as tabulações viram o separador confirmado — células vazias mantêm
 * posição. Linha de cabeçalho reconhecida (rótulos dos campos) vira erro claro em vez de
 * falha genérica de link. Linhas sem tabulação passam intactas para a leitura normal.
 */
export function normalizeSpreadsheetText(
  raw: string,
  format: ImportFormat,
): { text: string; headerError: UnitError | null } {
  const labels = format.fields.map((f) => f.label.trim().toLowerCase());
  const out: string[] = [];
  let headerError: UnitError | null = null;
  for (const line of raw.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim() || !line.includes("\t")) {
      out.push(line);
      continue;
    }
    const cells = line.split("\t");
    if (cells.length !== format.fields.length) {
      out.push(line);
      continue;
    }
    const words = cells.map((c) => c.trim().toLowerCase());
    const looksHeader = words.every((w, i) => {
      const l = labels[i]!;
      const firstWord = l.split(/\s+/)[0]!;
      return w.length > 0 && (l.startsWith(w) || w.startsWith(firstWord));
    });
    if (looksHeader) {
      if (!headerError)
        headerError = {
          item: 1,
          reason: `A primeira linha parece cabeçalho da planilha (${words.join(", ")}). Remova a linha de cabeçalho e cole só os itens.`,
        };
      out.push("");
      continue;
    }
    out.push(cells.join(format.separator));
  }
  return { text: out.join("\n"), headerError };
}

/**
 * Importação por grade: uma linha por unidade, uma coluna por campo do formato.
 * Células vazias mantêm sua posição; nada é deslocado. Qualquer erro bloqueia o lote inteiro.
 */
export function validateGridRows(
  rows: string[][],
  format: ImportFormat,
): { units: Array<{ value: string; cells: string[] }>; invalid: UnitError[] } {
  const invalid: UnitError[] = [];
  const units: Array<{ value: string; cells: string[]; item: number }> = [];
  const data = rows
    .map((cells, i) => ({ cells, i }))
    .filter(({ cells }) => cells.some((c) => c.trim().length > 0)); // linhas totalmente vazias são ignoradas
  for (const { cells, i } of data) {
    const errs = validateCells(cells, format, i + 1);
    if (errs.length) {
      invalid.push(...errs);
      continue;
    }
    units.push({ value: cells.join(format.separator), cells, item: i + 1 });
  }
  invalid.push(...duplicateIdErrors(units, format));
  return { units, invalid };
}
