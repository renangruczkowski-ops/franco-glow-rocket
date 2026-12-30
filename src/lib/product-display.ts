import type { AssetCategory } from "@/lib/assets.functions";

/** Prefixo interno de produtos fictícios de QA. Nunca aparece para clientes. */
export const QA_PREFIX = "[TESTE]";

export function isQaName(name: string | null | undefined) {
  return String(name ?? "").startsWith(QA_PREFIX);
}

/** Nome comercial exibido ao cliente: remove marcadores internos de QA. */
export function customerProductName(name: string | null | undefined) {
  const n = String(name ?? "");
  return isQaName(n) ? n.slice(QA_PREFIX.length).trim() : n;
}

/** Remove repetições de plataforma/selo apenas na apresentação, sem modificar o cadastro. */
export function productPlatformLabel(platform: string, tag: string) {
  const labels = [platform.trim(), tag.trim()].filter(Boolean);
  return labels
    .filter(
      (label, i) =>
        labels.findIndex(
          (other) => other.toLocaleLowerCase("pt-BR") === label.toLocaleLowerCase("pt-BR"),
        ) === i,
    )
    .join(" · ");
}

/**
 * Rótulos do selo do card de produto (desktop e celular).
 * showHighlight=false remove o rótulo "Destaque" e mantém apenas o Top salvo, sem alterar o cadastro.
 * first=true marca o primeiro produto da lista de Mais vendidos com o selo "Mais vendido".
 */
export function bestSellerPillLabels({
  curated,
  showHighlight,
  top,
  first,
}: {
  curated: boolean;
  showHighlight: boolean;
  top: number | null | undefined;
  first?: boolean;
}): { full: string | null; short: string | null } {
  const label = curated || first ? "Mais vendido" : "Destaque";
  if (top != null) {
    const short = `Top ${top}`;
    return { full: showHighlight ? `${label} · ${short}` : short, short };
  }
  return showHighlight ? { full: label, short: label } : { full: null, short: null };
}

/** Plataforma identificada só pelos dados cadastrados (categoria/plataforma/nome); sem certeza → ícone neutro. */
export function productKind(p: {
  category: string;
  platform: string;
  name: string;
}): AssetCategory {
  const cat = `${p.category} ${p.platform}`.toLowerCase();
  const all = `${cat} ${p.name}`.toLowerCase();
  if (/\bbm\b|business manager|meta/.test(all)) return "bm";
  if (/google|gmail/.test(cat)) return "google";
  if (/tiktok/.test(cat)) return "tiktok";
  if (/proxy/.test(cat)) return "proxy";
  if (/facebook|perfil/.test(cat)) return "perfil";
  return "outros";
}

/** Selo "Acompanha Instagram e página": só quando a lista de atributos do cadastro diz isso. */
export function includesInstagramAndPage(p: { attributes: string[] }): boolean {
  const norm = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  return p.attributes.some((item) => {
    const text = norm(item);
    return text.includes("instagram") && text.includes("pagina");
  });
}

/** Resumo curto do card: destaques do cadastro ou a 1ª linha da descrição, sem marcação, sempre no mesmo padrão. */
export function cardSummary(
  product: { description: string | null | undefined },
  details: { highlights: string[] },
): string {
  if (details.highlights.length) return details.highlights.slice(0, 2).join(" · ");
  const firstLine =
    (product.description ?? "")
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) ?? "";
  return firstLine.replace(/\*/g, "").trim();
}
