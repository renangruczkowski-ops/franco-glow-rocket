import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Filter, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { BestSellerCard } from "@/components/best-seller-card";
import { categoryVisual } from "@/components/platform-marks";
import { useCart } from "@/lib/cart-context";
import {
  categoryCount,
  categoryName,
  filterProducts,
  type SortOption,
  resolveCategory,
} from "@/lib/catalog";
import { useStorefront } from "@/lib/storefront";
import { CatalogEmpty, CatalogError, CatalogLoading } from "@/components/catalog-state";

type LojaSearch = {
  categoria: string;
  q: string;
  ordem: SortOption;
  estoque: boolean;
  pagina: number;
};

const sortLabels: Record<SortOption, string> = {
  vendas: "mais vendidos",
  "preco-asc": "menor preço",
  "preco-desc": "maior preço",
};
const PAGE_SIZE = 12;

export const Route = createFileRoute("/loja")({
  validateSearch: (search: Partial<Record<keyof LojaSearch, unknown>>): LojaSearch => ({
    categoria: typeof search["categoria"] === "string" ? search["categoria"] : "",
    q: typeof search["q"] === "string" ? search["q"] : "",
    ordem:
      search["ordem"] === "preco-asc" || search["ordem"] === "preco-desc"
        ? search["ordem"]
        : "vendas",
    estoque: search["estoque"] === true,
    pagina: Number(search["pagina"]) > 0 ? Math.floor(Number(search["pagina"])) : 1,
  }),
  head: () => ({
    meta: [
      { title: "Loja de ativos | Franco Contingência" },
      {
        name: "description",
        content:
          "A vitrine de ativos Franco está em preparação. Consulte o estoque de BMs disponível no Notion.",
      },
      { property: "og:title", content: "Loja de ativos | Franco Contingência" },
      {
        property: "og:description",
        content: "A vitrine de ativos está em preparação. Consulte as BMs disponíveis.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Loja,
});

function Loja() {
  const { categoria: rawCategoria, q, ordem, estoque, pagina } = Route.useSearch();
  const navigate = useNavigate({ from: "/loja" });
  const { add } = useCart();

  useEffect(() => {
    const term = q.trim();
    if (!term) return;
    const timer = window.setTimeout(
      () => trackEvent("search", { metadata: { length: term.length } }),
      800,
    );
    return () => window.clearTimeout(timer);
  }, [q]);

  const catalog = useStorefront();
  const products = catalog.data?.products ?? [];
  const categories = catalog.data?.categories ?? [];
  const categoria = resolveCategory(categories, rawCategoria);
  const list = filterProducts(products, {
    category: categoria,
    query: q,
    inStock: estoque,
    sort: ordem,
  });
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, pagina), pages);
  const visible = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function update(patch: Partial<LojaSearch>) {
    void navigate({ search: (previous) => ({ ...previous, ...patch, pagina: patch.pagina ?? 1 }) });
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-5 py-10 lg:px-8 lg:py-14">
        <p className="text-xs font-semibold uppercase tracking-widest text-brand-light">Loja</p>
        <h1 className="mt-2 font-display text-4xl font-semibold sm:text-5xl">Catálogo</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Escolha uma categoria ou consulte as BMs disponíveis no estoque.
        </p>

        <div className="mt-10 grid gap-8 lg:grid-cols-[260px_1fr]">
          <aside>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Categorias
            </p>
            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => update({ categoria: "" })}
                className={`flex w-full items-center justify-between rounded-lg border px-4 py-3 text-sm font-semibold transition-colors ${!categoria ? "border-primary/50 bg-primary/15 text-foreground" : "border-border bg-surface text-muted-foreground hover:text-foreground"}`}
              >
                Todas
              </button>
              {categories.map(({ id, name, icon: Icon }) => {
                const visual = categoryVisual(id);
                const Mark = visual.mark;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => update({ categoria: id })}
                    className={`flex w-full items-center justify-between rounded-lg border px-4 py-3 text-sm font-semibold transition-colors ${categoria === id ? "border-primary/50 bg-primary/15 text-foreground" : "border-border bg-surface text-muted-foreground hover:text-foreground"}`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {Mark ? (
                        <Mark className={`size-5 shrink-0 ${visual.markClass}`} />
                      ) : (
                        <Icon className="size-4 shrink-0 text-brand-light" />
                      )}{" "}
                      <span className="min-w-0 truncate">{name}</span>
                    </span>
                    <span className="ml-2 shrink-0 text-xs text-muted-foreground">
                      {(() => {
                        const n = filterProducts(products, {
                          category: id,
                          query: "",
                          inStock: false,
                          sort: "vendas",
                        }).length;
                        return n === 0 ? "Sem itens" : `${n} ${n === 1 ? "item" : "itens"}`;
                      })()}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <section>
            {products.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[240px] flex-1">
                  <Search className="absolute left-3.5 top-3 size-4 text-muted-foreground" />
                  <Input
                    aria-label="Buscar ativos"
                    value={q}
                    onChange={(event) => update({ q: event.target.value })}
                    placeholder="Buscar ativos..."
                    className="h-11 rounded-lg bg-surface pl-10"
                  />
                </div>
                <Button
                  variant={estoque ? "default" : "outline"}
                  className="h-11"
                  onClick={() => update({ estoque: !estoque })}
                >
                  <Filter /> Só em estoque
                </Button>
                {(["vendas", "preco-asc", "preco-desc"] as SortOption[]).map((option) => (
                  <Button
                    key={option}
                    variant={ordem === option ? "default" : "outline"}
                    className="h-11 capitalize"
                    onClick={() => update({ ordem: option })}
                  >
                    {sortLabels[option]}
                  </Button>
                ))}
              </div>
            )}

            {categoria && (
              <p className="mt-5 text-sm text-muted-foreground">
                Mostrando ativos de{" "}
                <strong className="text-foreground">{categoryName(categories, categoria)}</strong>.
              </p>
            )}

            <div className="mt-6">
              {catalog.isPending ? (
                <CatalogLoading />
              ) : catalog.isError ? (
                <CatalogError onRetry={() => void catalog.refetch()} />
              ) : products.length === 0 ? (
                <div className="border-y border-border py-12">
                  <p className="text-xs font-semibold uppercase text-brand-light">Em preparação</p>
                  <h2 className="mt-3 font-display text-2xl font-semibold">Ativos em revisão</h2>
                  <p className="mt-3 max-w-lg text-sm leading-6 text-muted-foreground">
                    Os detalhes e valores serão exibidos quando esta vitrine estiver pronta.
                    Enquanto isso, consulte o estoque de BMs.
                  </p>
                  <Button asChild className="mt-6">
                    <Link to="/bms-notion">
                      Ver estoque de BMs <ChevronRight />
                    </Link>
                  </Button>
                </div>
              ) : visible.length === 0 ? (
                <CatalogEmpty message="Nenhum ativo encontrado com esses filtros." />
              ) : (
                <div
                  className={`grid gap-3 sm:gap-4 ${visible.length === 1 ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" : "grid-cols-2 xl:grid-cols-3"}`}
                >
                  {visible.map((product) => (
                    <BestSellerCard
                      key={product.id}
                      product={product}
                      onAdd={add}
                      curated={false}
                      showHighlight={false}
                    />
                  ))}
                </div>
              )}
            </div>

            {pages > 1 && (
              <div className="mt-10 flex items-center justify-center gap-3">
                <Button
                  variant="outline"
                  disabled={page === 1}
                  onClick={() => update({ pagina: page - 1 })}
                >
                  <ChevronLeft /> Anterior
                </Button>
                <span className="text-sm text-muted-foreground">
                  Página {page} de {pages}
                </span>
                <Button
                  variant="outline"
                  disabled={page === pages}
                  onClick={() => update({ pagina: page + 1 })}
                >
                  Próxima <ChevronRight />
                </Button>
              </div>
            )}

            <p className="mt-10 text-center text-sm text-muted-foreground">
              Não achou o ativo?{" "}
              <Link to="/" className="text-brand-light hover:underline">
                Volte ao início
              </Link>{" "}
              e confira os destaques.
            </p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
