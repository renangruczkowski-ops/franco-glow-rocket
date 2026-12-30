import { blockFields } from "@/lib/inventory-blocks";
/**
 * Apresentação dos dados entregues a partir de um mapeamento explícito de campos por tipo de produto.
 * Nunca adivinha rótulos: sem mapeamento (ou com colunas a mais), a entrega é marcada como pendente de mapeamento.
 * Os valores são preservados exatamente (sem trim, sem alterar maiúsculas ou caracteres especiais).
 */
export type DeliveryFieldKind = "text" | "secret" | "link" | "totp_seed" | "temp_code";
export type DeliveryFieldDef = { label: string; kind: DeliveryFieldKind; purpose?: string };
export type DeliveryMapping = { separator: string; fields: DeliveryFieldDef[] };
export type DeliveryField = DeliveryFieldDef & { value: string };
export type DeliveryUnit = { fields: DeliveryField[]; unmapped: boolean; raw: string };

export const KIND_LABEL_HINT: Record<DeliveryFieldKind, string> = {
  text: "",
  secret: "",
  link: "",
  totp_seed: "Use esta chave para configurar o app autenticador. Ela é permanente.",
  temp_code: "Código de uso único, válido por pouco tempo.",
};

/** Cada linha não vazia é uma unidade completa; os campos vêm na ordem do mapeamento. */
const KIND_BY_LABEL: Record<string, DeliveryFieldKind> = {
  Senha: "secret",
  "Chave de configuração do 2FA": "totp_seed",
  "Código temporário": "temp_code",
};

export function parseDelivery(value: string, mapping: DeliveryMapping | null): DeliveryUnit[] {
  if (/^\s*produto\s*:/im.test(value)) {
    const blocks = value
      .replace(/\r\n?/g, "\n")
      .split(/\n(?=\s*produto\s*:)/i)
      .map((b) =>
        b
          .split("\n")
          .filter((l) => l.trim())
          .join("\n"),
      )
      .filter(Boolean);
    return blocks.map((raw) => {
      const f = blockFields(raw);
      if (!f) return { fields: [], unmapped: true, raw };
      return {
        raw,
        unmapped: false,
        fields: f
          .filter((x) => x.label !== "Produto" && x.value.length)
          .map((x) => ({ label: x.label, kind: KIND_BY_LABEL[x.label] ?? "text", value: x.value })),
      };
    });
  }
  const lines = value.split(/\r?\n/).filter((line) => line.length > 0 && line.trim().length > 0);
  return lines.map((raw) => {
    if (!mapping || !mapping.fields.length) return { fields: [], unmapped: true, raw };
    const parts = raw.split(mapping.separator);
    if (parts.length !== mapping.fields.length) return { fields: [], unmapped: true, raw };
    return {
      raw,
      unmapped: false,
      fields: mapping.fields
        .map((def, i) => ({ ...def, value: parts[i] ?? "" }))
        .filter((f) => f.value.length > 0),
    };
  });
}

export function fieldTitle(f: DeliveryFieldDef): string {
  return f.kind === "link" && f.purpose ? `${f.label} — ${f.purpose}` : f.label;
}

export function labeledText(productName: string, units: DeliveryUnit[]): string {
  const blocks = units.map((u) =>
    u.unmapped
      ? `Dados da entrega: ${u.raw}`
      : u.fields.map((f) => `${fieldTitle(f)}: ${f.value}`).join("\n"),
  );
  return [`Produto: ${productName}`, ...blocks].join("\n\n");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* usa o método alternativo */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
