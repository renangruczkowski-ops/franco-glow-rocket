import { queryOptions, useQuery } from "@tanstack/react-query";
import { mapCatalog } from "@/lib/catalog";
import { getStorefrontCatalog } from "@/lib/storefront.functions";

export const STOREFRONT_QUERY_KEY = ["storefront-catalog"] as const;

/**
 * Catálogo público. staleTime 0: toda tela que abre a loja busca de novo no servidor,
 * para um produto ocultado no Admin sumir na hora (sem esperar o cache do navegador).
 * Categorias vêm direto do banco (Facebook BM e Facebook Perfil são categorias reais).
  */
export const storefrontQueryOptions = queryOptions({
  queryKey: STOREFRONT_QUERY_KEY,
  queryFn: () => getStorefrontCatalog(),
  staleTime: 0,
  refetchOnMount: "always",
  refetchOnWindowFocus: true,
});

/** Catálogo público vindo do banco. Sem fallback para produtos fixos: em falha, a tela mostra erro. */
export function useStorefront() {
  return useQuery({ ...storefrontQueryOptions, select: mapCatalog });
}
