/**
 * Divide o conteúdo de um lote em unidades vendáveis.
 * - Formato em blocos: cada item começa em "Produto:" e termina antes do próximo "Produto:".
 *   As linhas internas são campos do MESMO item. Valores preservados exatamente.
 * - Formato antigo (sem "Produto:"): cada linha não vazia é uma unidade, como antes.
 * Blocos incompletos ou ambíguos invalidam a importação inteira (nada de importação parcial).
 */
export const BLOCK_REQUIRED_FIELDS = [
  "Produto",
  "E-mail",
  "Senha",
  "Chave de configuração do 2FA",
  "ID Google",
] as const;
const KNOWN = new Map<string, string>([
  ["produto", "Produto"],
  ["e-mail", "E-mail"],
  ["email", "E-mail"],
  ["senha", "Senha"],
  ["chave de configuração do 2fa", "Chave de configuração do 2FA"],
  ["id google", "ID Google"],
  ["código temporário", "Código temporário"],
]);
const START = /^\s*produto\s*:/i;

export type ParsedLot = {
  format: "blocks" | "lines";
  units: string[];
  invalid: Array<{ item: number; reason: string }>;
};

export function splitInventoryUnits(raw: string): ParsedLot {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  if (!lines.some((l) => START.test(l))) {
    return { format: "lines", units: lines.map((l) => l.trim()).filter(Boolean), invalid: [] };
  }
  const blocks: string[][] = [];
  const invalid: ParsedLot["invalid"] = [];
  let current: string[] | null = null;
  let orphan = false;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (START.test(line)) {
      current = [line];
      blocks.push(current);
      continue;
    }
    if (!current) {
      orphan = true;
      continue;
    }
    current.push(line);
  }
  if (orphan) invalid.push({ item: 0, reason: 'Há conteúdo antes do primeiro "Produto:".' });
  const units = blocks.map((block, i) => {
    const seen = new Set<string>();
    for (const line of block) {
      const m = /^([^:]+):\s?(.*)$/.exec(line);
      const label = m ? KNOWN.get(m[1]!.trim().toLowerCase()) : undefined;
      if (!m || !label) {
        invalid.push({
          item: i + 1,
          reason: `Campo sem identificação reconhecida: "${(m?.[1] ?? line).trim().slice(0, 40)}".`,
        });
        continue;
      }
      if (seen.has(label))
        invalid.push({ item: i + 1, reason: `Campo "${label}" repetido no mesmo item.` });
      if (!m[2]!.length) invalid.push({ item: i + 1, reason: `Campo "${label}" está vazio.` });
      seen.add(label);
    }
    for (const req of BLOCK_REQUIRED_FIELDS)
      if (!seen.has(req)) invalid.push({ item: i + 1, reason: `Falta o campo "${req}".` });
    return block.join("\n");
  });
  return { format: "blocks", units, invalid };
}

/** Lê um bloco já validado como campos rotulados (para a área de entrega). */
export function blockFields(value: string): Array<{ label: string; value: string }> | null {
  if (!START.test(value)) return null;
  const out: Array<{ label: string; value: string }> = [];
  for (const line of value.split("\n")) {
    const m = /^([^:]+):\s?(.*)$/.exec(line);
    const label = m ? KNOWN.get(m[1]!.trim().toLowerCase()) : undefined;
    if (!m || !label) return null;
    out.push({ label, value: m[2]! });
  }
  return out;
}

/** E-mail do bloco, normalizado só para comparar duplicidade (o valor salvo não muda). */
export function blockEmail(value: string): string | null {
  const v = blockFields(value)
    ?.find((f) => f.label === "E-mail")
    ?.value.trim()
    .toLowerCase();
  return v || null;
}
