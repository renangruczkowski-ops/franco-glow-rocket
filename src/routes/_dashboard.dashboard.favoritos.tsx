import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { findProduct, formatPrice } from "@/lib/catalog";
import { useStorefront } from "@/lib/storefront";
import { useCart } from "@/lib/cart-context";
import { useServerFn } from "@tanstack/react-start";
import { toggleFavorite } from "@/lib/dashboard.functions";
import { useQueryClient } from "@tanstack/react-query";
export const Route = createFileRoute("/_dashboard/dashboard/favoritos")({
  head: () => ({
    meta: [
      { title: "Favoritos | Franco Contingência" },
      { name: "description", content: "Produtos salvos na sua conta." },
      { property: "og:title", content: "Favoritos | Franco Contingência" },
      { property: "og:description", content: "Seus produtos favoritos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FavoritesPage,
});
function FavoritesPage() {
  const { data, isLoading } = useCustomerPortal();
  const catalog = useStorefront();
  const { add } = useCart();
  const change = useServerFn(toggleFavorite);
  const queryClient = useQueryClient();
  if (isLoading || !data || catalog.isPending) return <Skeleton className="h-[60vh]" />;
  const favorites = data.favorites
    .map((item) => findProduct(catalog.data?.products ?? [], item.product_id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  async function remove(id: number) {
    await change({ data: { productId: id, active: false } });
    await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
  }
  return (
    <>
      <DashboardPageHeader
        title="Favoritos"
        description="Ativos salvos para consultar e comprar depois."
      />
      {favorites.length === 0 ? (
        <DashboardEmpty
          title="Nenhum favorito"
          description="Salve produtos da loja para encontrá-los rapidamente aqui."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {favorites.map((product) => (
            <article key={product.id} className="rounded-lg border border-border bg-surface p-5">
              <p className="text-xs text-brand-light">{product.platform}</p>
              <h2 className="mt-2 font-semibold">{product.name}</h2>
              <p className="mt-4 text-xl font-semibold">{formatPrice(product.price)}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => add(product)}>
                  Adicionar ao carrinho
                </Button>
                <Button size="sm" asChild variant="outline">
                  <Link to="/produto/$id" params={{ id: String(product.id) }}>
                    Abrir
                  </Link>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void remove(product.id)}>
                  Remover
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
