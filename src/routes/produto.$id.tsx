import { useState, useEffect } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  MessageCircle,
  Minus,
  Plus,
  ShoppingCart,
  Wallet,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductGallery } from "@/components/product-gallery";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { BestSellerCard } from "@/components/best-seller-card";
import { InstagramPageBadge, ProductPrice } from "@/components/product-price";
import { hasProductPricePreview, productPricePreview } from "@/lib/product-price-preview";
import { ProductOfferFlag } from "@/components/product-offer-flag";
import { useProductDetailsPreview } from "@/lib/product-details-preview";
import { ProductHighlights } from "@/components/product-details";
import { ProductFeedbackSections } from "@/components/product-feedback-sections";
import { trackEvent } from "@/lib/analytics";
import { FavoriteButton } from "@/components/favorite-button";
import { useCart } from "@/lib/cart-context";
import { MAX_CART_QUANTITY } from "@/lib/cart-utils";
import { useAuth } from "@/lib/auth-context";
import { categoryName, findProduct, formatPrice, mapCatalog, relatedProducts } from "@/lib/catalog";
import { storefrontQueryOptions, useStorefront } from "@/lib/storefront";
import { CatalogError } from "@/components/catalog-state";
import { siteText, useSiteLinks, useSiteSettings } from "@/lib/site-config";
import {
  WHATSAPP_ORDER_NOTE,
  activeTier,
  displayStock,
  isMadeToOrder,
  isWhatsappOrder,
  shouldHideMtoLabel,
  tierDiscountPercent,
  tiersFor,
  whatsappOrderUrl,
} from "@/lib/quantity-discounts";
import { platformLinks } from "@/lib/platform-links";
import automationArtwork from "@/assets/franco-automacao-bms.png.asset.json";
import { useViewAsUserId } from "@/lib/view-mode";
import { VIEW_READ_ONLY } from "@/lib/storefront-view-policy";

export const Route = createFileRoute("/produto/$id")({
  loader: async ({ params, context }) => {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) throw notFound();
    // fetchQuery (e não ensureQueryData) para nunca abrir a página com dados antigos do cache.
    const catalog = mapCatalog(await context.queryClient.fetchQuery(storefrontQueryOptions));
    const product = findProduct(catalog.products, id);
    if (!product) throw notFound();
    return { product };
  },
  errorComponent: ({ reset }) => (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 py-20">
        <CatalogError onRetry={reset} />
      </main>
      <SiteFooter />
    </div>
  ),
  head: ({ loaderData }) => {
    if (!loaderData)
      return {
        meta: [
          { title: "Ativo não encontrado | Franco Contingência" },
          { name: "robots", content: "noindex" },
        ],
      };
    const { product } = loaderData;
    return {
      meta: [
        { title: `${product.name} | Franco Contingência` },
        { name: "description", content: product.description },
        { property: "og:title", content: product.name },
        { property: "og:description", content: product.description },
        { property: "og:type", content: "product" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: ProdutoPage,
});

function ProdutoPage() {
  const viewAs = useViewAsUserId();
  const loaded = Route.useLoaderData();
  const catalog = useStorefront();
  // Dados atuais do servidor prevalecem sobre o que veio no carregamento da página.
  const product =
    (catalog.data && findProduct(catalog.data.products, loaded.product.id)) ?? loaded.product;
  const categories = catalog.data?.categories ?? [];
  const unavailable = Boolean(
    catalog.data && !findProduct(catalog.data.products, loaded.product.id),
  );
  const { add, setOpen } = useCart();
  const { user } = useAuth();
  const [quantity, setQuantity] = useState(1);
  const mto = isMadeToOrder(product.id);
  const links = useSiteLinks();
  const waOrder = isWhatsappOrder(product.id);
  const stock = displayStock(product.id, product.stock);
  const basePrice = productPricePreview(product).displayed;
  const tier = activeTier(product.id, quantity);
  const unitPrice = tier ? tier.unitPriceCents / 100 : basePrice;
  const maxQuantity = mto ? MAX_CART_QUANTITY : Math.min(product.stock, MAX_CART_QUANTITY);
  const texts = useSiteSettings();
  const t = (key: string, fallback: string) => siteText(texts, key, fallback);
  // Características sem repetição (ignora diferenças de maiúsculas/espaços).
  const features = product.attributes.filter(
    (item, i, list) =>
      item.trim() &&
      list.findIndex((other) => other.trim().toLowerCase() === item.trim().toLowerCase()) === i,
  );
  const details = useProductDetailsPreview(product);
  const related = relatedProducts(catalog.data?.products ?? [], product);
  useEffect(() => {
    trackEvent("product_view", { entityType: "product", entityId: String(product.id) });
  }, [product.id]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-5 py-10 lg:px-8 lg:py-14">
        <p className="text-sm text-muted-foreground">
          <Link
            to="/loja"
            search={{ categoria: "", q: "", ordem: "vendas", estoque: false, pagina: 1 }}
            className="hover:text-foreground"
          >
            Loja
          </Link>{" "}
          / {categoryName(categories, product.category)}
        </p>

        <header className="mt-5">
          <div className="flex items-center justify-between gap-4">
            <span className="rounded-lg border border-border bg-background-secondary px-3 py-1.5 text-xs font-semibold">
              {product.platform}
            </span>
            <FavoriteButton productId={product.id} />
          </div>
          <h1 className="mt-4 break-words font-display text-2xl font-bold leading-tight sm:text-4xl">
            {product.name}
          </h1>
        </header>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <ProductGallery
            images={
              product.gallery?.length
                ? product.gallery
                : product.id === 280
                  ? [automationArtwork.url]
                  : []
            }
            name={product.name}
            category={product.category}
          />

          <aside
            className={`rounded-2xl border bg-surface p-6 sm:p-8 lg:sticky lg:top-24 ${hasProductPricePreview(product) ? "border-warning/45 shadow-[0_0_40px_-28px_var(--warning)]" : "border-primary/30"}`}
          >
            <ProductOfferFlag
              product={product}
              className="-mx-6 -mt-6 mb-5 px-6 pt-3 sm:-mx-8 sm:-mt-8 sm:mb-6 sm:px-8 sm:pt-4"
            />
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Preço
            </p>
            <ProductPrice product={product} className="mt-2 font-display text-4xl font-semibold" />
            <div className="mt-2">
              <InstagramPageBadge product={product} />
            </div>
            {waOrder ? (
              <>
                {WHATSAPP_ORDER_NOTE[product.id] && (
                  <p className="mt-2 text-sm font-semibold text-muted-foreground">
                    {WHATSAPP_ORDER_NOTE[product.id]}
                  </p>
                )}
                <Button asChild className="mt-6 h-12 w-full">
                  <a
                    href={whatsappOrderUrl(links.whatsapp, product.name)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle /> Pedir pelo WhatsApp
                  </a>
                </Button>
                <p className="mt-4 text-xs leading-5 text-muted-foreground">
                  Este serviço não é pago pelo site: o pedido e o acerto pelas mensagens entregues
                  são feitos com o atendimento no WhatsApp.
                </p>
              </>
            ) : (
              <>
                <div className="mt-6 flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Quantidade</span>
                  {stock > 0 ? (
                    <span className="text-sm text-muted-foreground">
                      Estoque <strong className="text-success">{stock} un.</strong>
                    </span>
                  ) : shouldHideMtoLabel(product.id) ? null : (
                    <span className="text-sm text-muted-foreground">Sem estoque</span>
                  )}
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Diminuir quantidade"
                    onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  >
                    <Minus />
                  </Button>
                  <span className="flex h-11 flex-1 items-center justify-center rounded-lg border border-border bg-background-secondary text-sm font-semibold">
                    {quantity}
                  </span>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Aumentar quantidade"
                    onClick={() => setQuantity((value) => Math.min(maxQuantity, value + 1))}
                  >
                    <Plus />
                  </Button>
                </div>
                {tiersFor(product.id).length > 0 && (
                  <div className="mt-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                    <p className="font-semibold text-warning">
                      Comprando em quantidade você paga menos por unidade:
                    </p>
                    <ul className="mt-2 space-y-1">
                      {tiersFor(product.id).map((t) => (
                        <li
                          key={t.minQuantity}
                          className={`flex items-center justify-between gap-2 ${t.minQuantity === tier?.minQuantity ? "font-semibold" : "text-muted-foreground"}`}
                        >
                          <span>Levando {t.minQuantity} ou mais</span>
                          <span>
                            {formatPrice(t.unitPriceCents / 100)} cada{" "}
                            <span className="text-xs">
                              ({tierDiscountPercent(Math.round(basePrice * 100), t.unitPriceCents)}%
                              off)
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-6 text-2xl font-semibold">
                  {quantity > 1 && tier && (
                    <del className="mr-2 text-base font-medium text-muted-foreground">
                      {formatPrice(basePrice * quantity)}
                    </del>
                  )}
                  {formatPrice(unitPrice * quantity)}
                  {tier && quantity > 1 && (
                    <span className="ml-2 text-sm font-medium text-success">
                      ({tierDiscountPercent(Math.round(basePrice * 100), tier.unitPriceCents)}% off)
                    </span>
                  )}
                </p>
                {unavailable && (
                  <p
                    role="alert"
                    className="mt-5 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm"
                  >
                    {t("product.unavailable", "Este produto não está mais disponível.")}
                  </p>
                )}
                <Button
                  title={viewAs ? VIEW_READ_ONLY : undefined}
                  className="mt-5 h-12 w-full"
                  disabled={Boolean(viewAs) || unavailable || (product.stock <= 0 && !mto)}
                  onClick={() => {
                    if (!viewAs) {
                      add(product, quantity);
                      setOpen(true);
                    }
                  }}
                >
                  {user ? "Comprar agora" : "Comprar"} <ArrowRight />
                </Button>
                <Button
                  title={viewAs ? VIEW_READ_ONLY : undefined}
                  variant="outline"
                  className="mt-3 h-12 w-full"
                  disabled={Boolean(viewAs) || unavailable || (product.stock <= 0 && !mto)}
                  onClick={() => {
                    if (!viewAs) {
                      add(product, quantity);
                      setOpen(true);
                    }
                  }}
                >
                  <ShoppingCart /> Adicionar ao carrinho
                </Button>
                {viewAs && <p className="mt-3 text-xs text-muted-foreground">{VIEW_READ_ONLY}</p>}
                {!user && (
                  <Button asChild variant="ghost" className="mt-3 h-11 w-full">
                    <Link to="/cadastro">Criar conta grátis</Link>
                  </Button>
                )}
                {/* eslint-disable-next-line no-constant-binary-expression -- aviso "sob encomenda" desligado de proposito */}
                {false && mto && (
                  <p className="mt-4 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm leading-5">
                    {shouldHideMtoLabel(product.id) ? (
                      <>
                        Retirada no <strong>atendimento</strong>: depois de pagar, chame no{" "}
                        <a
                          className="font-semibold underline"
                          href={platformLinks.whatsapp}
                          target="_blank"
                          rel="noreferrer"
                        >
                          WhatsApp
                        </a>{" "}
                        com o código do pedido para combinar a entrega.
                      </>
                    ) : (
                      <>
                        Venda <strong>sob encomenda</strong>: combinamos a entrega com você na
                        retirada do atendimento. Depois de pagar, chame no{" "}
                        <a
                          className="font-semibold underline"
                          href={platformLinks.whatsapp}
                          target="_blank"
                          rel="noreferrer"
                        >
                          WhatsApp
                        </a>{" "}
                        com o código do pedido.
                      </>
                    )}
                  </p>
                )}
                <p className="mt-4 text-xs leading-5 text-muted-foreground">
                  {t(
                    "product.price_note",
                    "Entrega feita na sua conta Franco e no e-mail cadastrado após a confirmação do pagamento.",
                  )}
                </p>
              </>
            )}
          </aside>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: Wallet,
              title: t("product.card1_title", "Pagamento simples"),
              text: t(
                "product.card1_text",
                "Finalize a compra com a conta Franco e receba o acesso.",
              ),
            },
            {
              icon: Zap,
              title: t("product.card2_title", "Entrega rápida"),
              text: t("product.card2_text", "Dados enviados na sua conta e no e-mail cadastrado."),
            },
            {
              icon: BadgeCheck,
              title: t("product.card3_title", "Suporte BR"),
              text: t(
                "product.card3_text",
                "Dúvidas? Fale com a Franco pelo Instagram ou suporte.",
              ),
            },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border border-border bg-surface p-5">
              <Icon className="size-5 text-brand-light" />
              <h2 className="mt-4 font-display text-base font-semibold">{title}</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>

        <section
          className="mt-6 rounded-2xl border border-border bg-surface p-5 sm:p-9"
          aria-labelledby="product-about-title"
        >
          <div className="mx-auto max-w-3xl">
            <h2 id="product-about-title" className="font-display text-xl font-semibold sm:text-2xl">
              {t("product.about_title", "Descrição")}
            </h2>
            <div className="mt-4 whitespace-pre-line break-words text-[15px] leading-7 text-muted-foreground">
              {product.description}
            </div>
            <div className="mt-4">
              <InstagramPageBadge product={product} />
            </div>
            {product.attributes.length === 0 && (
              <ProductHighlights details={details} className="mt-6 text-sm leading-6" />
            )}
            {features.length > 0 && (
              <div className="mt-7 border-t border-border pt-6">
                <h3 className="text-sm font-semibold text-foreground">Características</h3>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {features.map((feature) => (
                    <li
                      key={feature}
                      className="flex gap-3 rounded-lg border border-border/60 bg-background-secondary/50 p-3 text-sm leading-6 text-muted-foreground"
                    >
                      <Check className="mt-1 size-4 shrink-0 text-success" />{" "}
                      <span className="min-w-0 break-words">{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-7 rounded-lg bg-primary/5 p-4 text-sm leading-6 text-muted-foreground">
              {t(
                "product.digital_note",
                "Produto digital. Após a compra, o acesso fica disponível na sua conta Franco Contingência e é enviado para o e-mail cadastrado.",
              )}
            </p>
          </div>
        </section>

        <ProductFeedbackSections productId={product.id} faqs={details.faqs} />

        {related.length > 0 && (
          <section className="mt-14">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-brand-light">
                  {t("product.related_eyebrow", "Você também pode gostar")}
                </p>
                <h2 className="mt-2 font-display text-3xl font-semibold">
                  Mais vendidos · {categoryName(categories, product.category)}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("product.related_subtitle", "Outros ativos populares na mesma categoria")}
                </p>
              </div>
              <Link
                to="/loja"
                search={{
                  categoria: product.category,
                  q: "",
                  ordem: "vendas",
                  estoque: false,
                  pagina: 1,
                }}
                className="inline-flex items-center gap-2 text-sm font-semibold text-brand-light hover:underline"
              >
                Ver todos <ArrowRight className="size-4" />
              </Link>
            </div>
            <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {related.map((item) => (
                <BestSellerCard
                  key={item.id}
                  product={item}
                  onAdd={add}
                  curated={false}
                  showHighlight={false}
                />
              ))}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
