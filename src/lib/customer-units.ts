/**
 * "Ver produto" (Minhas compras): separa cada unidade entregue em campos.
 * 1) Unidade com estrutura real "Rótulo: valor" em todas as linhas → rótulos como escritos.
 * 2) Unidade em uma linha (ex.: código|e-mail|senha) → só com formato CONFIRMADO do produto
 *    e quantidade exata de partes; nunca adivinha posições.
 * 3) Caso contrário → conteúdo original oculto + aviso.
 * Proteção é explícita: só rótulos da lista pública (ou marcados "visível" no formato) aparecem;
 * qualquer outro campo, inclusive desconhecido, fica oculto até "Revelar".
 */
export type UnitField = { label: string; value: string; secret: boolean };
export type FormatField = {
  label: string;
  protected: boolean;
  required?: boolean;
  kind?: "text" | "link";
};
export type DeliveryFormat = {
  separator: string;
  fields: FormatField[];
  confirmed: boolean;
  unitSeparator?: string | null;
  unitType?: string | null;
  version?: number | null;
};

/** Campos de identificação que podem aparecer sem "Revelar". Todo o resto é protegido. */
export const PUBLIC_LABELS = new Set([
  "id",
  "e-mail",
  "email",
  "id google",
  "id da bm",
  "produto",
  "nome",
  "plataforma",
]);
export const isPublicLabel = (label: string) => PUBLIC_LABELS.has(label.trim().toLowerCase());

function labeled(raw: string): UnitField[] | null {
  const lines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => l.trim());
  if (!lines.length) return null;
  const out: UnitField[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const m = /^\s*([^:\n]{1,40}?)\s*:\s?(.*)$/.exec(line);
    if (!m) return null;
    const [, candidate, value] = m;
    if (candidate === undefined || value === undefined) return null;
    // O ":" de uma URL após texto/traços não é um separador de "Rótulo: valor".
    // Retorna ao conteúdo original, sem remover o prefixo nem reescrever a unidade.
    if (
      /^(https?|ftp)$/i.test(candidate) ||
      /[/\\{}[\]<>=|]/.test(candidate) ||
      (/^(?:\/\/)/.test(value) && /(?:https?|ftp)$/i.test(candidate.trim()))
    )
      return null;
    const label = candidate.trim();
    const key = label.toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    out.push({ label, value, secret: !isPublicLabel(label) });
  }
  return out;
}

function mapped(raw: string, f: DeliveryFormat | null): UnitField[] | null {
  if (!f || !f.confirmed || !f.separator || !f.fields.length) return null;
  if (raw.includes("\n")) return null;
  const parts = raw.split(f.separator);
  if (parts.length !== f.fields.length) return null;
  // Valores aparados: o separador real costuma ter espaços (ex.: " | "); o conteúdo original permanece intacto.
  return f.fields.map((d, i) => ({
    label: d.label,
    value: parts[i]!.trim(),
    secret: d.protected !== false,
  }));
}

export function unitFields(raw: string, format: DeliveryFormat | null = null): UnitField[] | null {
  // Linha de uma unidade no formato confirmado (ex.: BM "ID - Nome - Link 1 - Link 2") contém o
  // separador do formato: o formato explícito manda, sem tentar ler "Rótulo: valor" (URLs têm ":").
  if (
    format?.confirmed &&
    format.separator &&
    !raw.includes("\n") &&
    raw.includes(format.separator)
  ) {
    return mapped(raw, format);
  }
  return labeled(raw) ?? mapped(raw, format);
}

/** Lê o formato salvo, descartando qualquer coisa fora do esperado. */
export function parseFormat(
  row: {
    separator: string;
    fields: unknown;
    confirmed: boolean;
    unit_separator?: string | null;
    unit_type?: string | null;
    version?: number | null;
  } | null,
): DeliveryFormat | null {
  if (!row || !Array.isArray(row.fields)) return null;
  const fields = row.fields
    .filter(
      (x): x is FormatField =>
        !!x && typeof x === "object" && typeof (x as FormatField).label === "string",
    )
    .map((x) => ({
      label: x.label,
      protected: x.protected !== false,
      required: x.required !== false,
      kind: x.kind === "link" ? ("link" as const) : ("text" as const),
    }));
  return fields.length
    ? {
        separator: row.separator,
        fields,
        confirmed: row.confirmed,
        unitSeparator: row.unit_separator ?? null,
        unitType: row.unit_type ?? null,
        version: row.version ?? null,
      }
    : null;
}

/**
 * Cópia do formato gravada na entrega (secure_payload.format): vale mesmo se o formato
 * do produto mudar depois — entregas antigas nunca são reinterpretadas. Já foi confirmada
 * no momento da entrega, então aqui ela sempre vale como confirmada.
 */
export function parseSnapshot(raw: unknown): DeliveryFormat | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o["separator"] !== "string") return null;
  return parseFormat({
    separator: o["separator"],
    fields: o["fields"],
    confirmed: true,
    unit_separator: typeof o["unit_separator"] === "string" ? o["unit_separator"] : null,
    unit_type: typeof o["unit_type"] === "string" ? o["unit_type"] : null,
    version: typeof o["version"] === "number" ? o["version"] : null,
  });
}
