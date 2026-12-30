import { queryOptions, useQuery } from "@tanstack/react-query";
import { getPublicSections } from "@/lib/public-sections.functions";
import { publicTempEmailEnabled } from "@/lib/temp-email/public-access";

export type SectionKey =
  | "loja"
  | "bms-com-gastos"
  | "bms-notion"
  | "mais-vendidos"
  | "sms"
  | "email-temporario"
  | "conteudos-gratuitos"
  | "mentorias"
  | "ferramentas"
  | "parcerias"
  | "venda-conosco"
  | "link.youtube"
  | "link.instagram"
  | "link.comunidade"
  | "dashboard.favoritos"
  | "dashboard.carteira"
  | "dashboard.beneficios"
  | "dashboard.indique-e-ganhe"
  | "dashboard.cashback"
  | "dashboard.premiacoes"
  | "dashboard.fornecedor"
  | "proxy"
  | "dashboard.proxy";

/** Rota (prefixo) → seção. Login, conta, segurança, checkout e Admin nunca entram aqui. */
const routeSections: Array<[string, SectionKey]> = [
  ["/loja", "loja"],
  ["/produto", "loja"],
  ["/bms-com-gastos", "bms-com-gastos"],
  ["/bms-notion", "bms-notion"],
  ["/mais-vendidos", "mais-vendidos"],
  ["/sms", "sms"],
  ["/email-temporario", "email-temporario"],
  ["/conteudos-gratuitos", "conteudos-gratuitos"],
  ["/conteudos", "conteudos-gratuitos"],
  ["/mentorias", "mentorias"],
  ["/ferramentas", "ferramentas"],
  ["/parcerias", "parcerias"],
  ["/venda-conosco", "venda-conosco"],
  ["/dashboard/favoritos", "dashboard.favoritos"],
  ["/dashboard/carteira", "dashboard.carteira"],
  ["/dashboard/beneficios", "dashboard.beneficios"],
  ["/dashboard/indique-e-ganhe", "dashboard.indique-e-ganhe"],
  ["/dashboard/cashback", "dashboard.cashback"],
  ["/dashboard/premiacoes", "dashboard.premiacoes"],
  ["/dashboard/fornecedor", "dashboard.fornecedor"],
  ["/proxy", "proxy"],
  ["/dashboard/proxy", "dashboard.proxy"],
];

export function sectionForPath(pathname: string): SectionKey | null {
  for (const [prefix, key] of routeSections) {
    if (pathname === prefix || pathname.startsWith(prefix + "/")) return key;
  }
  return null;
}

export const SECTION_VISIBILITY_QUERY = ["section-visibility"] as const;
export const sectionVisibilityQueryOptions = queryOptions({
  queryKey: SECTION_VISIBILITY_QUERY,
  staleTime: 30_000,
  refetchOnWindowFocus: true,
  queryFn: () => getPublicSections(),
});

/** Extrai a seção de um destino (rota relativa ou URL do próprio site). */
export function sectionForHref(href: string | null | undefined): SectionKey | null {
  if (!href) return null;
  try {
    const url = new URL(href, "https://local.invalid");
    if (
      url.origin !== "https://local.invalid" &&
      typeof window !== "undefined" &&
      url.origin !== window.location.origin
    )
      return null;
    return sectionForPath(url.pathname);
  } catch {
    return null;
  }
}

/** Estado público de visibilidade. Sem registro = visível. Enquanto carrega ou em falha, seções ficam ocultas (fail-closed). */
export function useSectionVisibility() {
  const query = useQuery(sectionVisibilityQueryOptions);
  const map = query.data?.map ?? {};
  const order = query.data?.order ?? {};
  return {
    ready: query.isSuccess || query.isError,
    loading: query.isPending,
    failed: query.isError,
    isVisible: (key: SectionKey) =>
      (key === "email-temporario" && publicTempEmailEnabled) ||
      (query.isSuccess && map[key] !== false),
    /** Ordem escolhida no Admin > Visibilidade (menor aparece antes). */
    orderOf: (key: SectionKey) => order[key] ?? 0,
  };
}
