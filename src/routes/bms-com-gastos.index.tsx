import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDownUp,
  ExternalLink,
  MessageCircle,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { BmCartLink, Countdown } from "@/components/bm-store";
import { BmBanner, BmPremiumCard, currencyOf, Flag, TypeLogo } from "@/components/bms/bm-premium";
import { DEMO_BM_ITEMS } from "@/components/bms/bm-demo";
import { DailyOffers, RotatingBanner } from "@/components/bms/stock-burn";
import { metaSummary } from "@/lib/bm-stock";
import { getPublicBmStock } from "@/lib/bm-stock.functions";
import {
  BM_ASSET_TYPES,
  bmWhatsappLink,
  EMPTY_FILTERS,
  matchesFilters,
  promoActive,
  type BmFilters,
} from "@/lib/bm-stock";
import { useSiteLinks } from "@/lib/site-config";
import { offersFirst, isDailyOffer } from "@/lib/daily-offers";

const PAGE_SIZE = 12;

export const Route = createFileRoute("/bms-com-gastos/")({
  head: () => ({
    meta: [
      { title: "BMs com Gastos | Franco Contingência" },
      {
        name: "description",
        content:
          "Compre BMs com histórico de gastos, contas Google Ads e outros ativos. Entrega pelo WhatsApp após a confirmação do pagamento.",
      },
      { property: "og:title", content: "BMs com Gastos | Franco Contingência" },
      { property: "og:description", content: "Estoque atualizado de BMs com gastos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BmsPage,
});

const selectCls = "h-9 rounded-md border border-input bg-background px-2 text-sm";

function BmsPage() {
  const platformLinks = useSiteLinks();
  const fetchStock = useServerFn(getPublicBmStock);
  const {
    data: realItems = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({ queryKey: ["bm-stock"], queryFn: () => fetchStock(), staleTime: 60 * 1000 });
  // Demonstração visual apenas em desenvolvimento (?demo=1); nunca no site publicado.
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).get("demo") === "1")
      setDemo(true);
  }, []);
  const items = demo ? DEMO_BM_ITEMS : realItems;
  const [f, setF] = useState<BmFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<"recent" | "price_asc" | "price_desc" | "spend">("recent");
  const set = <K extends keyof BmFilters>(k: K, v: BmFilters[K]) => {
    setF((cur) => ({ ...cur, [k]: v }));
    setPage(1);
  };

  const filtered = useMemo(() => {
    const list = items.filter((i) => matchesFilters(i, f));
    const price = (i: (typeof items)[number]) =>
      i.promo_price_cents && promoActive(i) ? i.promo_price_cents : i.price_cents;
    const spend = (i: (typeof items)[number]) =>
      i.asset_type === "meta_ads" ? metaSummary(i.details ?? {}).totalSpend : null;
    const cmpNull = (a: number | null | undefined, b: number | null | undefined, dir: 1 | -1) =>
      a == null ? (b == null ? 0 : 1) : b == null ? -1 : (a - b) * dir;
    if (sort === "price_asc") list.sort((a, b) => cmpNull(price(a), price(b), 1));
    else if (sort === "price_desc") list.sort((a, b) => cmpNull(price(a), price(b), -1));
    else if (sort === "spend") list.sort((a, b) => cmpNull(spend(a), spend(b), -1));

    return sort === "recent" ? offersFirst(list) : list;
  }, [items, f, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);
  const visible = filtered.slice(0, page * PAGE_SIZE);
  const curCounts = useMemo(
    () =>
      ["BRL", "USD", "EUR", "GBP"]
        .map((c) => [c, items.filter((i) => currencyOf(i) === c).length] as const)
        .filter(([c, n]) => n > 0 || c !== "GBP"),
    [items],
  );
  const offers = useMemo(() => items.filter(isDailyOffer), [items]);
  const offerEnd = useMemo(
    () =>
      offers
        .map((o) => (promoActive(o) ? o.promo_ends_at : null))
        .filter((d): d is string => Boolean(d))
        .sort()[0] ?? null,
    [offers],
  );
  const typeCounts = useMemo(
    () =>
      new Map<string, number>(
        BM_ASSET_TYPES.map((t) => [
          t.value as string,
          items.filter((i) => i.asset_type === t.value).length,
        ]),
      ),
    [items],
  );
  const years = useMemo(
    () =>
      [...new Set(items.map((i) => i.year).filter((y): y is number => !!y))].sort((a, b) => b - a),
    [items],
  );
  const currencies = useMemo(
    () =>
      [
        ...new Set(items.map((i) => (i.details?.currency || "").toUpperCase()).filter(Boolean)),
      ].sort(),
    [items],
  );
  const activeFilters = Object.entries(f).filter(
    ([k, v]) => k !== "type" && k !== "search" && v,
  ).length;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <div className="mx-auto max-w-[1400px] px-4 py-5 lg:px-6">
          <div className="mb-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            {platformLinks.bmsNotionPublic && (
              <Button
                asChild
                variant="outline"
                className="h-auto min-h-16 whitespace-normal text-center"
              >
                <a href={platformLinks.bmsNotionPublic} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-4 shrink-0" />
                  <span className="min-w-0">Veja o catálogo via Notion</span>
                </a>
              </Button>
            )}
            {platformLinks.community && (
              <Button
                asChild
                variant="outline"
                className="h-auto min-h-16 whitespace-normal border-success/50 bg-success/10 text-success hover:bg-success/20 hover:text-success"
              >
                <a href={platformLinks.community} target="_blank" rel="noopener noreferrer">
                  <Users className="size-5 shrink-0" />
                  <span className="min-w-0 text-left">
                    <span className="block">Acesse a comunidade de BMS</span>
                    <span className="block text-xs font-medium">
                      Ofertas diárias exclusivas do grupo
                    </span>
                  </span>
                  <ExternalLink className="size-3.5 shrink-0" />
                </a>
              </Button>
            )}
          </div>
          <RotatingBanner items={items} />
          <DailyOffers items={items} />
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
            <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-20 lg:self-start">
              <div
                role="tablist"
                aria-label="Categorias do estoque"
                aria-orientation="vertical"
                className="bmx-side"
              >
                {[{ value: "", label: "Todos" }, ...BM_ASSET_TYPES]
                  .filter((t) => !t.value || (typeCounts.get(t.value) ?? 0) > 0)
                  .map((t) => {
                    const count = t.value ? (typeCounts.get(t.value) ?? 0) : items.length;
                    return (
                      <button
                        key={t.value || "all"}
                        type="button"
                        role="tab"
                        aria-selected={f.type === t.value}
                        onClick={() => set("type", t.value)}
                      >
                        <span className="bmx-side-logo">
                          <TypeLogo type={t.value} className="size-5" />
                        </span>
                        {t.label}
                        <span className="n">{count}</span>
                      </button>
                    );
                  })}
              </div>
              <div className="bmx-side" aria-label="Atalhos do estoque">
                <a
                  href={bmWhatsappLink(platformLinks.whatsapp, "BMs com Gastos")}
                  target="_blank"
                  rel="noreferrer"
                  className="bmx-side-link"
                >
                  <MessageCircle className="size-4" />
                  Atendimento
                </a>
                <Link to="/bms-com-gastos/carrinho" className="bmx-side-link">
                  <ShoppingBag className="size-4" />
                  Carrinho
                </Link>
              </div>
              <div className="bmx-side p-3" aria-label="Filtros do estoque">
                <p className="flex items-center gap-2 px-1 pb-2 text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                  <SlidersHorizontal className="size-3.5" />
                  Filtros
                </p>
                <div className="grid gap-3">
                  <Range
                    label="Preço (R$)"
                    min={f.priceMin}
                    max={f.priceMax}
                    onMin={(v) => set("priceMin", v)}
                    onMax={(v) => set("priceMax", v)}
                  />
                  <Range
                    label="Gastos (R$)"
                    min={f.spendMin}
                    max={f.spendMax}
                    onMin={(v) => set("spendMin", v)}
                    onMax={(v) => set("spendMax", v)}
                  />
                  <Field label="Verificada">
                    <select
                      className={selectCls}
                      value={f.verified}
                      onChange={(e) => set("verified", e.target.value as BmFilters["verified"])}
                    >
                      <option value="">Todas</option>
                      <option value="yes">Sim</option>
                      <option value="no">Não</option>
                    </select>
                  </Field>
                  <Field label="Nº de contas">
                    <select
                      className={selectCls}
                      value={f.accounts}
                      onChange={(e) => set("accounts", e.target.value as BmFilters["accounts"])}
                    >
                      <option value="">Todas</option>
                      <option value="1">1</option>
                      <option value="3">3</option>
                      <option value="5">5</option>
                      <option value="5+">Mais de 5</option>
                    </select>
                  </Field>
                  <Field label="Limite">
                    <select
                      className={selectCls}
                      value={f.limit}
                      onChange={(e) => set("limit", e.target.value as BmFilters["limit"])}
                    >
                      <option value="">Todos</option>
                      <option value="lt1k">Até R$ 1.000</option>
                      <option value="1k-5k">R$ 1.000 a R$ 5.000</option>
                      <option value="5k+">Acima de R$ 5.000</option>
                      <option value="unlimited">Ilimitada</option>
                    </select>
                  </Field>
                  <Field label="Ano">
                    <select
                      className={selectCls}
                      value={f.year}
                      onChange={(e) => set("year", e.target.value)}
                    >
                      <option value="">Todos</option>
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Moeda">
                    <select
                      className={selectCls}
                      value={f.currency}
                      onChange={(e) => set("currency", e.target.value)}
                    >
                      <option value="">Todas</option>
                      {currencies.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Dívidas na BM">
                    <select
                      className={selectCls}
                      value={f.debt}
                      onChange={(e) => set("debt", e.target.value as BmFilters["debt"])}
                    >
                      <option value="">Indiferente</option>
                      <option value="no">Sem dívidas</option>
                      <option value="yes">Com dívidas</option>
                    </select>
                  </Field>
                </div>
              </div>
            </aside>
            <section className="min-w-0">
              {offers.length > 0 && offerEnd && (
                <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
                  Ofertas do dia terminam em <Countdown to={offerEnd} />
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={f.search}
                    onChange={(e) => set("search", e.target.value)}
                    placeholder="Buscar BMs com gastos…"
                    aria-label="Buscar no estoque de BMs"
                    className="h-11 rounded-xl bg-surface pl-9"
                  />
                </div>
                {curCounts.map(([c, n]) => (
                  <button
                    key={c}
                    type="button"
                    className="bmx-pill"
                    aria-pressed={f.currency === c}
                    onClick={() => set("currency", f.currency === c ? "" : c)}
                  >
                    <Flag code={c} className="size-6" />
                    <span className="text-left font-semibold">
                      {c}
                      <small>
                        {n} {n === 1 ? "BM" : "BMs"}
                      </small>
                    </span>
                  </button>
                ))}
                <label className="bmx-pill ml-auto">
                  <ArrowDownUp className="size-4" />
                  <span className="sr-only">Ordenar</span>
                  <select
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value as typeof sort);
                      setPage(1);
                    }}
                    className="bg-transparent text-sm outline-none"
                  >
                    <option value="recent">Destaques</option>
                    <option value="price_asc">Menor preço</option>
                    <option value="price_desc">Maior preço</option>
                    <option value="spend">Mais gasto</option>
                  </select>
                </label>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <p className="text-xs text-muted-foreground">
                  {isLoading
                    ? "Carregando estoque…"
                    : `${filtered.length} de ${items.length} ativos`}
                </p>
                {activeFilters > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setF({ ...EMPTY_FILTERS, type: f.type, search: f.search });
                      setPage(1);
                    }}
                  >
                    <X />
                    Limpar filtros
                  </Button>
                )}
              </div>

              {isError ? (
                <div className="mt-6 rounded-lg border border-destructive/40 bg-surface p-6 text-sm text-destructive">
                  Não foi possível carregar o estoque agora.{" "}
                  <button className="font-semibold underline" onClick={() => void refetch()}>
                    Tentar novamente
                  </button>
                </div>
              ) : isLoading ? (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <div
                      key={i}
                      className="bmx-skel h-72 rounded-2xl border border-border bg-surface"
                    />
                  ))}
                </div>
              ) : filtered.length === 0 ? (
                <div className="mt-6 flex min-h-[40vh] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface p-8 text-center">
                  <h2 className="font-display text-xl font-semibold">Nenhum ativo encontrado</h2>
                  <p className="mt-2 max-w-md text-sm text-muted-foreground">
                    Ajuste a busca e os filtros ou fale com a equipe: novos ativos entram no estoque
                    com frequência.
                  </p>
                  <Button asChild className="mt-6">
                    <a
                      href={bmWhatsappLink(platformLinks.whatsapp, "BMs com Gastos")}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle />
                      Falar com a equipe
                    </a>
                  </Button>
                </div>
              ) : (
                <>
                  <div className="bmx-offer-grid mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {visible.map((item, idx) => (
                      <BmPremiumCard key={item.id} item={item} index={idx % PAGE_SIZE} />
                    ))}
                  </div>
                  {page < pages && (
                    <div className="mt-6 flex justify-center">
                      <Button variant="outline" onClick={() => setPage(page + 1)}>
                        Mostrar mais ({filtered.length - visible.length} restantes)
                      </Button>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}
function Range({
  label,
  min,
  max,
  onMin,
  onMax,
}: {
  label: string;
  min: string;
  max: string;
  onMin: (v: string) => void;
  onMax: (v: string) => void;
}) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <Input
          inputMode="decimal"
          placeholder="Mín."
          value={min}
          onChange={(e) => onMin(e.target.value)}
          className="h-9"
        />
        <Input
          inputMode="decimal"
          placeholder="Máx."
          value={max}
          onChange={(e) => onMax(e.target.value)}
          className="h-9"
        />
      </div>
    </Field>
  );
}
