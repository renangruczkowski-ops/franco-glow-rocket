import { type Product } from "@/lib/catalog";
import { selectBestSellers } from "@/lib/best-seller-selection";
import { useSiteSettings } from "@/lib/site-config";
import { useStorefront } from "@/lib/storefront";

/**
 * Lista de mais vendidos administrada pelo Admin (Configurações → Textos e links),
 * chave `store.best_sellers` com os IDs separados por vírgula.
 * Sem curadoria salva, mostramos destaques da loja — nunca números de vendas inventados.
 * Produtos inativos/arquivados não vêm do catálogo público, então somem da curadoria.
 */
export function useBestSellers(limit = 8): {
  items: Product[];
  configured: boolean;
  loading: boolean;
  failed: boolean;
} {
  const settings = useSiteSettings();
  const { data, isPending, isError } = useStorefront();
  const products = data?.products ?? [];
  const raw = settings["store.best_sellers"] ?? "";
  return { ...selectBestSellers(products, raw, limit), loading: isPending, failed: isError };
}
