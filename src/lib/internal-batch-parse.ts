/**
 * Controle interno — "Colar unidades em lote": uma linha = uma unidade.
 * Formato: código | identificação | e-mail | observações (separador "|" ou tabulação).
 * Só o código é obrigatório; códigos repetidos são rejeitados com o número da linha.
 */
export type PastedUnit = {
  line: number;
  code: string;
  ident: string;
  email: string;
  notes: string;
};
export type PasteError = { line: number; text: string; reason: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parsePastedUnits(text: string): { units: PastedUnit[]; errors: PasteError[] } {
  const units: PastedUnit[] = [];
  const errors: PasteError[] = [];
  const seen = new Map<string, number>();
  text.split(/\r?\n/).forEach((raw, i): void => {
    const line = i + 1;
    const t = raw.trim();
    if (!t) return;
    const parts = (t.includes("\t") ? t.split("\t") : t.split("|")).map((p) => p.trim());
    if (parts.length > 4) {
      errors.push({ line, text: t, reason: "mais de 4 campos (use no máximo 3 separadores)" });
      return;
    }
    const [code = "", ident = "", email = "", notes = ""] = parts;
    if (!code) {
      errors.push({ line, text: t, reason: "código vazio" });
      return;
    }
    if (code.length > 120) {
      errors.push({ line, text: t, reason: "código com mais de 120 caracteres" });
      return;
    }
    if (ident.length > 200) {
      errors.push({ line, text: t, reason: "identificação muito longa" });
      return;
    }
    if (email && (!EMAIL.test(email) || email.length > 255)) {
      errors.push({ line, text: t, reason: "e-mail inválido" });
      return;
    }
    if (notes.length > 2000) {
      errors.push({ line, text: t, reason: "observações muito longas" });
      return;
    }
    const k = code.toLowerCase();
    if (seen.has(k)) {
      errors.push({ line, text: t, reason: `código duplicado (igual à linha ${seen.get(k)})` });
      return;
    }
    seen.set(k, line);
    units.push({ line, code, ident, email, notes });
  });
  return { units, errors };
}

export const PASTE_EXAMPLE = [
  "UN-001 | BM Teste A | contato.a@exemplo.com | Guardar até revisão",
  "UN-002 | BM Teste B | contato.b@exemplo.com |",
  "UN-003 | BM Teste C | | Sem e-mail",
  "UN-004 | BM Teste D | contato.d@exemplo.com | Conferir verificação",
].join("\n");

export const composeNotes = (u: { email: string; notes: string }) =>
  [u.email ? `E-mail: ${u.email}` : "", u.notes].filter(Boolean).join("\n") || null;
