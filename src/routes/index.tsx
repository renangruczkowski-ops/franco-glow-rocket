import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  ChevronRight,
  Flame,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { BestSellerCard } from "@/components/best-seller-card";
import { useBestSellers } from "@/lib/best-sellers";
import { useCart } from "@/lib/cart-context";
import { categoryCount } from "@/lib/catalog";
import { storefrontQueryOptions, useStorefront } from "@/lib/storefront";
import { CatalogError, CatalogLoading } from "@/components/catalog-state";
import { categoryVisual } from "@/components/platform-marks";
import rocketAsset from "@/assets/franco-rocket-official.png.asset.json";
import { AnimatedRocket } from "@/components/animated-rocket";
import { MemberPromoHero } from "@/components/member-promo-hero";
import { useAuth } from "@/lib/auth-context";
import { BmsStockPreview } from "@/components/bms-stock-preview";
import {
  siteSettingsQueryOptions,
  siteText,
  useSiteSettings,
  useSiteText,
} from "@/lib/site-config";
import { sectionVisibilityQueryOptions, useSectionVisibility } from "@/lib/section-visibility";
import { HOME_ORDER_KEY, parseHomeOrder } from "@/lib/home-order";
import { homeBannersQuery, useHomeBanners } from "@/lib/home-banners";
import { HomeBannerImage } from "@/components/home-banner-image";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    // Textos do SEO vêm do Admin; se a leitura falhar, ficam os textos atuais.
    const [settings] = await Promise.all([
      context.queryClient
        .ensureQueryData(siteSettingsQueryOptions)
        .catch(() => ({}) as Record<string, string>),
      context.queryClient.fetchQuery(storefrontQueryOptions).catch(() => undefined),
      context.queryClient.ensureQueryData(sectionVisibilityQueryOptions).catch(() => undefined),
      context.queryClient.ensureQueryData(homeBannersQuery).catch(() => undefined),
    ]);
    return { settings };
  },
  head: ({ loaderData }) => {
    const s = loaderData?.settings ?? {};
    return {
      meta: [
        {
          title: siteText(
            s,
            "home.seo_title",
            "Franco Contingência | Ativos digitais a pronta entrega",
          ),
        },
        {
          name: "description",
          content: siteText(
            s,
            "home.seo_description",
            "Marketplace de ativos para Facebook, Google Ads, TikTok, WhatsApp, proxies e e-mails.",
          ),
        },
        {
          property: "og:title",
          content: siteText(s, "home.og_title", "Franco Contingência | Operação sem parar"),
        },
        {
          property: "og:description",
          content: siteText(
            s,
            "home.og_description",
            "Escolha seus ativos digitais e compre com praticidade.",
          ),
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: Index,
});

function Index() {
  const [slide, setSlide] = useState(0);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { add } = useCart();
  const bestSellers = useBestSellers(8);
  const { user, loading: authLoading } = useAuth();
  const { isVisible: v } = useSectionVisibility();
  const catalog = useStorefront();
  const categories = catalog.data?.categories ?? [];
  const products = catalog.data?.products ?? [];
  const heroEyebrow = useSiteText("home.hero_eyebrow", "Marketplace de ativos digitais");
  const heroTitle = useSiteText("home.hero_title", "Sua operação pronta para");
  const heroHighlight = useSiteText("home.hero_highlight", "continuar crescendo.");
  const heroSubtitle = useSiteText(
    "home.hero_subtitle",
    "Encontre os ativos certos para anúncios, contingência e infraestrutura. Consulte o estoque e monte seu carrinho sem precisar entrar.",
  );
  const texts = useSiteSettings();
  const t = (key: string, fallback: string) => siteText(texts, key, fallback);
  const homeOrder = parseHomeOrder(texts[HOME_ORDER_KEY]);
  const ord = (id: Parameters<typeof homeOrder.indexOf>[0]) => ({
    order: homeOrder.indexOf(id) + 1,
  });

  const bannerQuery = useHomeBanners();
  const banners = bannerQuery.data ?? [];
  const current = banners[slide] ?? banners[0];
  const [readyBanner, setReadyBanner] = useState<string | null>(null);

  useEffect(() => {
    if (banners.length < 2 || (current?.image_url && readyBanner !== current.id)) return;
    const id = window.setTimeout(() => setSlide((value) => (value + 1) % banners.length), 2500);
    return () => window.clearTimeout(id);
  }, [banners.length, current?.id, current?.image_url, readyBanner, slide]);

  function goToStore(patch: { categoria?: string; q?: string }) {
    void navigate({
      to: "/loja",
      search: {
        categoria: patch.categoria ?? "",
        q: patch.q ?? "",
        ordem: "vendas",
        estoque: false,
        pagina: 1,
      },
    });
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="flex flex-col">
        {!authLoading && user ? (
          <MemberPromoHero />
        ) : (
          <section className="page-glow relative overflow-hidden border-b border-border">
            <AnimatedRocket />
            <div className="mx-auto grid min-h-[590px] max-w-7xl items-center gap-10 px-5 py-14 lg:grid-cols-[.93fr_1.07fr] lg:px-8 lg:py-16">
              <div>
                <p className="mb-4 inline-flex items-center gap-2 text-xs font-semibold uppercase text-brand-light">
                  <Sparkles className="size-4" /> {heroEyebrow}
                </p>
                <h1 className="max-w-2xl font-display text-4xl font-semibold leading-[1.06] sm:text-5xl lg:text-6xl">
                  {heroTitle} <span className="brand-text">{heroHighlight}</span>
                </h1>
                <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground">
                  {heroSubtitle}
                </p>
                {v("loja") && (
                  <form
                    className="relative mt-8 max-w-xl"
                    onSubmit={(event) => {
                      event.preventDefault();
                      goToStore({ q: query });
                    }}
                  >
                    <Search className="absolute left-4 top-3.5 size-5 text-muted-foreground" />
                    <Input
                      aria-label="Buscar produtos"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Busque por BM, Google Ads, proxy..."
                      className="h-12 rounded-lg bg-surface pl-12 pr-28"
                    />
                    <Button type="submit" className="absolute right-1.5 top-1.5 h-9">
                      Buscar
                    </Button>
                  </form>
                )}
              </div>

              <div
                className={`relative overflow-hidden rounded-xl border border-primary/30 bg-surface p-7 sm:p-10 ${current?.image_url ? "aspect-[3/2] w-full" : "min-h-[410px]"}`}
              >
                <div className="absolute inset-0 bg-[linear-gradient(145deg,var(--surface),var(--background-secondary))]" />
                {current ? (
                  current.image_url ? (
                    <div className="absolute inset-0 z-10">
                      <div
                        aria-hidden={false}
                        className="absolute inset-0 flex items-center justify-center bg-card"
                      >
                        <HomeBannerImage
                          source={current.image_url}
                          title={current.title}
                          id={current.id}
                          onReady={setReadyBanner}
                        />
                        {v("loja") && (
                          <Button
                            variant="ghost"
                            type="button"
                            aria-label={`${current.cta_label}: ${current.title}`}
                            onClick={() => goToStore({ categoria: current.category_slug })}
                            className="absolute inset-0 h-full w-full rounded-none p-0 hover:bg-transparent"
                          />
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      key={current.id}
                      className="relative z-10 flex min-h-[330px] animate-in fade-in slide-in-from-right-full duration-700 ease-out flex-col"
                    >
                      <p className="text-sm font-semibold text-brand-light">{current.eyebrow}</p>
                      <h2 className="mt-4 max-w-md font-display text-3xl font-semibold sm:text-4xl">
                        {current.title}
                      </h2>
                      <p className="mt-4 max-w-md leading-7 text-muted-foreground">
                        {current.body}
                      </p>
                      {v("loja") && (
                        <Button
                          className="mt-7 w-fit"
                          onClick={() => goToStore({ categoria: current.category_slug })}
                        >
                          {current.cta_label} <ArrowRight />
                        </Button>
                      )}
                      <img
                        src={rocketAsset.url}
                        alt=""
                        aria-hidden="true"
                        className="rocket-float absolute -bottom-20 -right-20 w-64 opacity-20 sm:w-72"
                      />
                    </div>
                  )
                ) : (
                  <div
                    className="relative z-10 flex min-h-[330px] flex-col"
                    aria-busy={bannerQuery.isPending}
                    aria-label={bannerQuery.isPending ? "Carregando destaques" : undefined}
                  >
                    {bannerQuery.isPending && (
                      <>
                        <div className="h-4 w-24 animate-pulse rounded bg-border" />
                        <div className="mt-5 h-9 w-72 max-w-full animate-pulse rounded bg-border" />
                        <div className="mt-4 h-4 w-80 max-w-full animate-pulse rounded bg-border" />
                      </>
                    )}
                    <img
                      src={rocketAsset.url}
                      alt=""
                      aria-hidden="true"
                      className="rocket-float absolute -bottom-20 -right-20 w-64 opacity-20 sm:w-72"
                    />
                  </div>
                )}
                {banners.length > 1 && (
                  <div
                    className="absolute bottom-5 left-7 right-7 z-20 grid gap-2"
                    style={{ gridTemplateColumns: `repeat(${banners.length}, minmax(0, 1fr))` }}
                  >
                    {banners.map((banner, index) => (
                      <button
                        key={banner.id}
                        type="button"
                        aria-label={`Mostrar ${banner.eyebrow}`}
                        onClick={() => setSlide(index)}
                        className={`h-1 rounded-full transition-colors ${slide === index ? "brand-gradient" : "bg-border"}`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {v("loja") && (
          <section id="ativos" style={ord("ativos")} className="py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-5 lg:px-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-brand-light">
                    {t("home.assets_eyebrow", "ATIVOS QUE TEMOS")}
                  </p>
                  <h2 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">
                    {t("home.assets_title", "Escolha a plataforma")}
                  </h2>
                  <p className="mt-3 text-muted-foreground">
                    {t(
                      "home.assets_subtitle",
                      "Contas digitais por plataforma, prontas para comprar.",
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => goToStore({})}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-brand-light hover:underline"
                >
                  Ver todos <ArrowRight className="size-4" />
                </button>
              </div>
              {catalog.isPending ? (
                <CatalogLoading
                  count={10}
                  className="mt-9 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5"
                />
              ) : catalog.isError ? (
                <div className="mt-9">
                  <CatalogError onRetry={() => void catalog.refetch()} />
                </div>
              ) : (
                <div className="mt-9 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                  {categories.map(({ id, name, detail, icon: Icon }) => {
                    const visual = categoryVisual(id);
                    const Mark = visual.mark;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => goToStore({ categoria: id })}
                        className={`group flex min-h-[170px] flex-col rounded-lg border bg-surface p-5 text-left transition-all hover:-translate-y-0.5 hover:border-primary/45 hover:bg-surface-hover`}
                      >
                        <span className={`grid size-12 place-items-center`}>
                          {Mark ? (
                            <Mark className={`size-7 ${visual.markClass}`} />
                          ) : (
                            <Icon className="size-6 text-brand-light" />
                          )}
                        </span>
                        <h3 className="mt-5 font-display text-base font-semibold">{name}</h3>
                        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
                        <div className="mt-4 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>
                            {products.length > 0
                              ? `${categoryCount(products, id)} opções`
                              : "Em preparação"}
                          </span>
                          <ChevronRight className="size-4 transition-transform group-hover:translate-x-1" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {v("mais-vendidos") && (
          <section
            id="mais-vendidos"
            style={ord("mais-vendidos")}
            className="border-t border-border bg-background-secondary py-16 sm:py-20"
          >
            <div className="mx-auto max-w-7xl px-5 lg:px-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="inline-flex items-center gap-2 text-sm font-semibold text-warning">
                    <Flame className="size-4" /> {t("home.bestsellers_eyebrow", "MAIS PROCURADOS")}
                  </p>
                  <h2 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">
                    {t("home.bestsellers_title", "Mais vendidos")}
                  </h2>
                </div>
                <Link
                  to="/mais-vendidos"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-brand-light hover:underline"
                >
                  Ver todos <ArrowRight className="size-4" />
                </Link>
              </div>
              {bestSellers.loading ? (
                <CatalogLoading
                  count={4}
                  className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
                />
              ) : bestSellers.failed ? (
                <div className="mt-9">
                  <CatalogError onRetry={() => void catalog.refetch()} />
                </div>
              ) : bestSellers.items.length === 0 ? (
                <p className="mt-9 border-t border-border pt-6 text-sm text-muted-foreground">
                  Ativos em preparação. Confira o estoque de{" "}
                  <Link to="/bms-notion" className="font-semibold text-brand-light hover:underline">
                    BMs com Gastos
                  </Link>
                  .
                </p>
              ) : (
                <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {bestSellers.items.map((product, index) => (
                    <BestSellerCard
                      key={product.id}
                      product={product}
                      onAdd={add}
                      curated={bestSellers.configured}
                      first={index === 0}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
        {v("venda-conosco") && (
          <section
            data-home="venda-conosco"
            style={ord("venda-conosco")}
            className="border-t border-border py-14"
          >
            <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-5 sm:flex-row sm:items-center lg:px-8">
              <div>
                <p className="text-sm font-semibold text-brand-light">
                  {t("home.supplier_eyebrow", "PARCERIA COMERCIAL")}
                </p>
                <h2 className="mt-2 font-display text-2xl font-semibold">
                  {t("home.supplier_title", "Tem ativos para fornecer?")}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {t(
                    "home.supplier_body",
                    "Envie sua empresa para análise e conheça a futura operação de parceiros Franco.",
                  )}
                </p>
              </div>
              <Button asChild variant="outline">
                <Link to="/venda-conosco">
                  {t("home.supplier_cta", "Venda conosco")} <ArrowRight />
                </Link>
              </Button>
            </div>
          </section>
        )}
        {(v("bms-notion") || v("bms-com-gastos")) && (
          <div data-home="bms" style={ord("bms")}>
            <BmsStockPreview native={v("bms-com-gastos")} />
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
