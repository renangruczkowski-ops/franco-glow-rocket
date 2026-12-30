import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Flame } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { BestSellerCard } from "@/components/best-seller-card";
import { useBestSellers } from "@/lib/best-sellers";
import { useCart } from "@/lib/cart-context";
import { useStorefront } from "@/lib/storefront";
import { CatalogEmpty, CatalogError, CatalogLoading } from "@/components/catalog-state";

export const Route = createFileRoute("/mais-vendidos")({
  head: () => ({
    meta: [
      { title: "Mais vendidos | Franco Contingência" },
      {
        name: "description",
        content:
          "Os ativos digitais mais procurados da Franco Contingência, com estoque e preço atualizados.",
      },
      { property: "og:title", content: "Mais vendidos | Franco Contingência" },
      {
        property: "og:description",
        content: "Seleção dos ativos mais procurados da loja Franco Contingência.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BestSellersPage,
});

function BestSellersPage() {
  const { add } = useCart();
  const { items, configured, loading, failed } = useBestSellers(12);
  const catalog = useStorefront();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <section className="page-glow border-b border-border py-14">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <p className="inline-flex items-center gap-2 rounded-full bg-warning/15 px-3 py-1 text-xs font-semibold uppercase text-warning">
              <Flame className="size-4" /> Mais vendidos
            </p>
            <h1 className="mt-5 font-display text-4xl font-semibold sm:text-5xl">Tops Franco</h1>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              {configured
                ? "Seleção mantida pela equipe Franco com base nos ativos de maior saída."
                : "Ranking de vendas reais entra em operação junto com os pedidos. Por enquanto, estes são os destaques da loja."}
            </p>
            <Link
              to="/loja"
              search={{ categoria: "", q: "", ordem: "vendas", estoque: false, pagina: 1 }}
              className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand-light hover:underline"
            >
              Ver catálogo completo <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
        <section className="py-14">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            {loading ? (
              <CatalogLoading
                count={8}
                className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4"
              />
            ) : failed ? (
              <CatalogError onRetry={() => void catalog.refetch()} />
            ) : items.length === 0 ? (
              <CatalogEmpty />
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
                {items.map((product, index) => (
                  <BestSellerCard
                    key={product.id}
                    product={product}
                    onAdd={add}
                    curated={configured}
                    first={index === 0}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
