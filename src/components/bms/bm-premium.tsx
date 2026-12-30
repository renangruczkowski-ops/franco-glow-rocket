import { offerPresentation } from "./offer-presentation";
import { couponAllowed, isDailyOffer } from "@/lib/daily-offers";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Eye, Wallet, RefreshCw, Receipt } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { trackEvent } from "@/lib/analytics";
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Flame,
  Headphones,
  LayoutGrid,
  MessageCircle,
  ShieldCheck,
  ShoppingCart,
  Users,
  Zap,
  BarChart3,
  Globe,
  FileText,
  Send,
  Store,
  Tag,
} from "lucide-react";
import {
  bmCycleLabel,
  bmCycleTotalLabel,
  bmDebtLabel,
  isHybridBm,
  bmInfoLines,
  canBuyOnSite,
  bmWhatsappLink,
  formatMoney,
  metaSummary,
  promoActive,
  discountPercent,
  effectivePriceCents,
  formatBmPrice,
  type BmStockItem,
} from "@/lib/bm-stock";
import { useBmBuy } from "@/components/bm-store";
import { useViewAsUserId } from "@/lib/view-mode";
import { VIEW_READ_ONLY } from "@/lib/storefront-view-policy";
import { useSiteLinks } from "@/lib/site-config";
import { FacebookF, GoogleG, TikTokMark } from "@/components/assets/asset-logos";

export function MetaMark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 32"
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinecap="round"
    >
      <path d="M8 24c0-10 5-17 10-17 6 0 9 7 14 13s8 11 14 11c5 0 10-4 10-12S51 4 46 4c-6 0-10 7-14 13S24 28 18 28c-6 0-10-2-10-4z" />
    </svg>
  );
}

const FLAGS: Record<string, string> = { BRL: "🇧🇷", USD: "🇺🇸", EUR: "🇪🇺", GBP: "🇬🇧" };
export const flagOf = (c: string) => FLAGS[c] ?? "🏳️";

/** Bandeiras em SVG: emojis de bandeira viram letras/quadrados no Windows. */
export function Flag({ code, className = "size-5" }: { code: string; className?: string }) {
  const c = code.toUpperCase();
  const body =
    c === "BRL" ? (
      <>
        <rect width="24" height="24" fill="#009C3B" />
        <path d="M12 4 21 12 12 20 3 12z" fill="#FFDF00" />
        <circle cx="12" cy="12" r="4.2" fill="#002776" />
      </>
    ) : c === "USD" ? (
      <>
        <rect width="24" height="24" fill="#fff" />
        {[0, 2, 4, 6, 8, 10, 12].map((i) => (
          <rect
            key={i}
            y={i * 1.85}
            width="24"
            height="0.95"
            fill="#B22234"
            transform="scale(1 1.95)"
          />
        ))}
        <rect width="11" height="12" fill="#3C3B6E" />
      </>
    ) : c === "EUR" ? (
      <>
        <rect width="24" height="24" fill="#003399" />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <circle
              key={i}
              cx={12 + Math.cos(a) * 6.5}
              cy={12 + Math.sin(a) * 6.5}
              r="1"
              fill="#FFCC00"
            />
          );
        })}
      </>
    ) : c === "GBP" ? (
      <>
        <rect width="24" height="24" fill="#012169" />
        <path d="M0 0 24 24M24 0 0 24" stroke="#fff" strokeWidth="4" />
        <path d="M0 0 24 24M24 0 0 24" stroke="#C8102E" strokeWidth="1.5" />
        <path d="M12 0v24M0 12h24" stroke="#fff" strokeWidth="6" />
        <path d="M12 0v24M0 12h24" stroke="#C8102E" strokeWidth="3.4" />
      </>
    ) : (
      <rect width="24" height="24" fill="currentColor" opacity=".3" />
    );
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0 rounded-full ring-1 ring-border`}
      aria-hidden="true"
    >
      <clipPath id={`f-${c}`}>
        <circle cx="12" cy="12" r="12" />
      </clipPath>
      <g clipPath={`url(#f-${c})`}>{body}</g>
    </svg>
  );
}

export function WhatsAppMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#25D366" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z" />
      <path
        fill="#fff"
        d="M17.2 14.3c-.3-.1-1.7-.8-1.9-.9-.3-.1-.5-.1-.6.1l-.9 1.1c-.2.2-.3.2-.6.1a7 7 0 0 1-3.5-3c-.3-.5.3-.4.8-1.3.1-.2 0-.3 0-.5l-.8-2c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3c-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3 1.8.8 2.5.8 3.4.7.6-.1 1.7-.7 2-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3z"
      />
    </svg>
  );
}

/** Logo colorido por tipo de ativo (sidebar e cards). */
export function TypeLogo({ type, className = "size-5" }: { type: string; className?: string }) {
  if (type === "meta_ads") return <MetaMark className={`${className} text-meta`} />;
  if (type === "google_ads") return <GoogleG className={className} />;
  if (type === "tiktok_ads") return <TikTokMark className={className} />;
  if (type === "perfis") return <FacebookF className={className} />;
  if (type === "bm_disparo") return <WhatsAppMark className={className} />;
  const I = TYPE_ICON[type] ?? (type === "" ? LayoutGrid : Tag);
  const tone =
    type === "proxys" ? "text-success" : type === "paginas" ? "text-warning" : "text-brand-light";
  return <I className={`${className} ${tone}`} />;
}
export const currencyOf = (i: BmStockItem) => (i.details?.currency || "").toUpperCase();

const TYPE_ICON: Record<string, typeof LayoutGrid> = {
  meta_ads: LayoutGrid,
  google_ads: BarChart3,
  bm_disparo: Send,
  perfis: Users,
  paginas: FileText,
  proxys: Globe,
  tiktok_ads: Zap,
  shopify_payments: Store,
};
export const typeIcon = (t: string) => TYPE_ICON[t] ?? Tag;

export function BmBanner(_props: { items: BmStockItem[] }) {
  const perks: [typeof BarChart3, string, string][] = [
    [BarChart3, "Histórico real de gastos", "p1"],
    [ShieldCheck, "Contas ativas e verificadas", "p2"],
    [Zap, "Limites prontos para escalar", "p3"],
    [Headphones, "Suporte especializado", "p4"],
  ];
  return (
    <section className="bmx-hero">
      <div className="bmx-hero-grid" aria-hidden="true" />
      <div className="bmx-beam" aria-hidden="true" />
      <div className="relative z-10 grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-brand-light">
            // BMs com gastos
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-5xl">
            Business Managers
            <br />
            <span className="bmx-grad-text">com histórico real de gastos</span>
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
            BMs verificadas, contas ativas, limites disponíveis e prontas para escalar suas
            campanhas. Escolha, analise os detalhes e compre com segurança.
          </p>
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {perks.map(([I, l, k]) => (
              <li key={l} className="flex items-center gap-2 text-xs font-medium">
                <span className={`bmx-ico bmx-${k}`}>
                  <I className="size-4" />
                </span>
                {l}
              </li>
            ))}
          </ul>
        </div>
        {/* Composição ilustrativa da arte aprovada: números decorativos, não ligados a nenhuma BM real. */}
        <div className="bmx-art" aria-hidden="true">
          <div className="bmx-orb" />
          <div className="bmx-orb bmx-orb2" />
          <div className="bmx-chart">
            <small>Gastos Totais</small>
            <b>US$ 234.850</b>
            <em>↑ +12%</em>
            <span className="bars">
              {[30, 45, 38, 60, 72, 90].map((h, i) => (
                <i key={i} style={{ height: `${h}%` }} />
              ))}
            </span>
          </div>
          <div className="bmx-tile">
            <MetaMark className="h-20 w-36 text-meta" />
          </div>
          <div className="bmx-float bmx-f1">
            <small>5 Contas de Anúncios</small>
            <span className="flex -space-x-1.5 pt-1">
              {[0, 1, 2, 3].map((i) => (
                <i key={i} className="bmx-av" />
              ))}
              <i className="bmx-av bmx-av-n">+2</i>
            </span>
          </div>
          <div className="bmx-float bmx-f2">
            <small>Limite Disponível</small>
            <b>US$ 12.500</b>
          </div>
          <div className="bmx-float bmx-f3">
            <small>Ano de Criação</small>
            <b>2022</b>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Remove bandeiras do Brasil do título: a moeda BRL já aparece no cartão. */
export function displayTitle(t: string) {
  return t
    .replace(/🇧🇷/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function BmPremiumCard({
  item,
  index = 0,
  compact = false,
  offer = false,
}: {
  item: BmStockItem;
  index?: number;
  compact?: boolean;
  offer?: boolean;
}) {
  const viewAs = useViewAsUserId();
  const buy = useBmBuy();
  const links = useSiteLinks();
  const isMeta = item.asset_type === "meta_ads";
  const s = isMeta ? metaSummary(item.details ?? {}) : null;
  const created = (item.details?.accounts ?? []).filter((a) => a.created);
  const cur = currencyOf(item);
  const cycles = created.map((a) => a.cycle).filter(Boolean);
  const anyDebt = created.some((a) => a.debt);
  const allKnownNoDebt = created.length > 0 && !anyDebt;
  const taxExempt = created.some((a) => a.tax_exempt);
  const price = effectivePriceCents(item);
  const priceLabel = price != null ? (formatBmPrice(price) ?? "Consulte") : "Consulte";
  const promo = promoActive(item);
  const presentation = offerPresentation(item);
  const highlighted = offer || isDailyOffer(item);
  // Toda BM em promoção (Black Friday, queima de estoque, promoção ou preço promocional) ganha etiqueta verde sobreposta. Só visual.
  const promoTag = !highlighted && presentation.promotion;
  const promoTagText = presentation.blackFriday
    ? "Oferta Black Friday"
    : presentation.burn
      ? "Queima de estoque"
      : "Promoção";
  const promoPct =
    promo && item.price_cents != null && item.promo_price_cents != null
      ? discountPercent(item.price_cents, item.promo_price_cents)
      : null;
  const limit = s && s.limitLabel && s.limitLabel !== "—" ? s.limitLabel : null;
  // Valores na moeda de origem cadastrada no Admin; se só houver R$, usa R$.
  const originSum = created
    .map((a) => a.spend_origin)
    .filter((v): v is number => typeof v === "number");
  const spend = originSum.length
    ? formatMoney(
        originSum.reduce((x, y) => x + y, 0),
        cur || "BRL",
      )
    : s?.totalSpend != null
      ? formatMoney(s.totalSpend)
      : null;
  const lim = s?.unlimited
    ? "Ilimitado"
    : s?.maxLimit != null
      ? formatMoney(s.maxLimit, cur || "BRL")
      : limit;
  const g = item.details ?? {};
  const NA = "Não informado";
  const accountsCount = isMeta
    ? s && s.accountCount > 0
      ? String(s.accountCount)
      : NA
    : g.account_count != null
      ? String(g.account_count)
      : NA;
  // Ciclo é texto por conta (não somável): uma conta → valor; várias → valores distintos; nada → Não informado.
  const cycleVals = isMeta ? [...new Set(cycles)] : g.cycle ? [g.cycle] : [];
  const cycleLabel = bmCycleLabel(item);
  const debtLabel = bmDebtLabel(item);
  // Card é resumo: ciclo somado em um único valor (moeda de origem, sem conversão); ciclos por conta ficam nos detalhes.
  const cycleCardLabel = offer && isMeta ? bmCycleTotalLabel(item) : cycleLabel;
  const spendLabel =
    (isMeta ? spend : g.total_spend != null ? formatMoney(g.total_spend) : null) ?? NA;
  const facts: [typeof Wallet, string, string][] = [
    [Wallet, "Gastos totais", spendLabel],
    [CalendarDays, "Ano", item.year ? String(item.year) : NA],
    [BadgeCheck, "Verificação", item.verified ? "Verificada" : "Não verificada"],
    [BarChart3, "Contas de anúncio", accountsCount],
    [RefreshCw, "Ciclo total", cycleLabel],
    [Receipt, "Dívida total", debtLabel],
  ];
  // Card de oferta: resumo com ciclo somado (moeda de origem, sem conversão); ciclos por conta ficam nos detalhes.
  // Oferta mostra só 4 dados: verificação e ano viram selos entre o título e os dados.
  const factsShown = offer
    ? facts
        .filter(([, l]) => l !== "Ano" && l !== "Verificação")
        .map(
          ([Ic, l, v]) =>
            [Ic, l, l === "Ciclo total" ? cycleCardLabel : v] as [typeof Wallet, string, string],
        )
    : facts;
  const [previewOpen, setPreviewOpen] = useState(false);
  const descLines = bmInfoLines(item.info ?? "");
  const isDemo = item.id.startsWith("demo-");
  const tone =
    item.asset_type === "bm_disparo"
      ? "wa"
      : cur === "USD"
        ? "usd"
        : cur === "BRL"
          ? "brl"
          : cur === "GBP" || cur === "EUR"
            ? "gbp"
            : "";
  void lim;
  void allKnownNoDebt;
  void taxExempt;
  void anyDebt;
  return (
    <article
      data-tone={tone}
      className={`bmx-card ${highlighted || promoTag ? "bmx-offer-highlight" : ""} ${offer ? `daily-card ${presentation.promotion ? "daily-promotional" : ""}` : item.offer_of_day ? "is-hot" : ""} ${compact ? "h-full !p-1.5 sm:!p-4" : ""}`}
      style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
    >
      {highlighted && (
        <span className="bmx-offer-label">
          <Flame className="size-3.5 shrink-0" aria-hidden />
          Oferta do dia
        </span>
      )}
      {promoTag && (
        <span className="bmx-offer-label flash-offer-tag">
          <Zap
            className="flash-offer-bolt relative z-10 size-3.5 shrink-0 fill-current"
            aria-hidden
          />
          <span className="relative z-10 uppercase">
            {promoTagText}
            {promoPct ? ` · -${promoPct}%` : ""}
          </span>
        </span>
      )}
      {offer ? (
        <span className="daily-logo-flag absolute right-3 top-3" aria-hidden="true">
          <span className="daily-logo-strong grid size-8 place-items-center rounded-full">
            {isMeta ? (
              <MetaMark className="h-3.5 w-6 text-meta" />
            ) : (
              <TypeLogo type={item.asset_type} className="size-4" />
            )}
          </span>
          {cur && (
            <span className="daily-flag">
              <Flag code={cur} className="size-5" />
            </span>
          )}
        </span>
      ) : (
        <span className="absolute left-3 top-3 grid size-7 place-items-center" aria-hidden="true">
          {isMeta ? (
            <MetaMark className="h-4 w-7 text-meta" />
          ) : (
            <TypeLogo type={item.asset_type} className="size-5" />
          )}
        </span>
      )}

      <div
        className={`min-w-0 ${offer ? "pr-14 text-left" : "text-center"} ${compact ? "pt-7 sm:px-6 sm:pt-0" : "px-6"}`}
      >
        {offer && (
          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-warning bg-background/60 px-3 py-1 text-[11px] font-bold uppercase text-warning shadow-[0_0_10px_hsl(var(--warning)/0.35)]">
            <span aria-hidden>🔥</span>Queima de estoque
          </span>
        )}
        <h2
          className={`break-words font-display font-bold ${compact ? "text-[10px] leading-4 sm:text-base sm:leading-6" : "text-base leading-6"}`}
        >
          {offer ? item.title : displayTitle(item.title)}
        </h2>
        {item.details?.data_pending && (
          <span className="mt-1.5 inline-block rounded-full border border-warning/50 px-2 py-0.5 text-[10px] font-semibold text-warning">
            Dados pendentes
          </span>
        )}
        {offer && (item.verified || item.year) && (
          <div className="mt-1.5 flex flex-wrap items-center justify-start gap-1.5 text-left">
            {item.verified && (
              <span className="daily-seal-verified inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold">
                <BadgeCheck className="size-3" aria-hidden />
                Verificada
              </span>
            )}
            {item.year && (
              <span className="daily-seal-year inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold">
                <CalendarDays className="size-3" aria-hidden />
                {item.year}
              </span>
            )}
          </div>
        )}
      </div>
      <dl
        className={`mt-2.5 grid-cols-2 gap-x-3 gap-y-2 text-xs ${compact ? "hidden sm:grid" : "grid"}`}
      >
        {factsShown.map(([Ic, l, v]) => (
          <div key={l} className="bmx-fact min-w-0 rounded-md px-2 py-1.5 text-center">
            <dt className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
              <Ic aria-hidden className="bmx-fact-ico size-3.5 shrink-0" />
              {l}
            </dt>
            <dd
              className={`mt-0.5 truncate text-sm font-semibold ${v === NA ? "font-normal text-muted-foreground" : l === "Gastos totais" || l === "Ciclo total" || (l === "Verificação" && item.verified) ? "text-success" : "text-foreground"}`}
              title={v}
            >
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="break-words pr-6">{item.title}</DialogTitle>
            <DialogDescription>
              {isDemo ? "Visualização fictícia de demonstração." : "Resumo público desta BM."}
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {facts.map(([Ic, l, v]) => (
              <div key={l}>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Ic aria-hidden className="size-3.5 shrink-0" />
                  {l}
                </dt>
                <dd className="font-semibold break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {descLines.length ? (
            <div className="mt-2 grid gap-1.5 text-sm leading-6">
              {descLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Descrição pública não informada.</p>
          )}
          {isDemo ? (
            <p className="mt-2 rounded-md border border-dashed border-border p-2 text-xs text-muted-foreground">
              Demonstração fictícia: não há página de detalhes nem compra para este item.
            </p>
          ) : (
            <Link
              to="/bms-com-gastos/$slug"
              params={{ slug: item.slug }}
              className="bmx-btn mt-2"
              data-track="bms:detalhes-previa"
            >
              Ver detalhes <ArrowRight className="size-4" />
            </Link>
          )}
        </DialogContent>
      </Dialog>
      <div className="mt-auto grid items-end gap-2 pt-4 grid-cols-[minmax(0,1fr)_auto]">
        {offer && price != null && price > 0 && !couponAllowed(item.id) ? (
          <div className="min-w-0">
            {item.price_cents != null && item.price_cents > price && (
              <p className="text-xs text-muted-foreground">
                De <s className="font-semibold">{formatBmPrice(item.price_cents)}</s>
              </p>
            )}
            <p
              className={`text-warning font-display font-black leading-none ${compact ? "text-[11px] sm:text-[1.7rem]" : "text-[1.7rem]"}`}
            >
              {formatBmPrice(price)}
            </p>
            <p className="mt-1 text-xs font-semibold text-success">
              Desconto máximo · cupom não se aplica
            </p>
          </div>
        ) : offer && price != null && price > 0 ? (
          (() => {
            // Mesmo cálculo do carrinho BMS (FRANCO10: 10%, arredondado para baixo).
            const off = Math.floor((price * 1000) / 10000);
            return (
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  Preço normal <s className="font-semibold">{formatBmPrice(price)}</s>
                </p>
                <p
                  className={`text-warning font-display font-black leading-none ${compact ? "text-[11px] sm:text-[1.7rem]" : "text-[1.7rem]"}`}
                >
                  {formatBmPrice(price - off)}
                </p>
                <p className="mt-1 text-xs font-semibold text-success">
                  Com FRANCO10 (-10%) · você economiza {formatBmPrice(off)}
                </p>
              </div>
            );
          })()
        ) : (
          <div className="min-w-0">
            {promo && item.price_cents != null && (
              <s className="bmx-price-old block text-sm font-semibold">
                {formatBmPrice(item.price_cents)}
              </s>
            )}
            <p
              className={`text-warning font-display font-black leading-none ${compact ? "text-[11px] sm:text-[1.7rem]" : "text-[1.7rem]"}`}
            >
              {priceLabel}
            </p>
          </div>
        )}
        <div className="flex flex-col gap-1.5 items-end">
          {(offer ? presentation.hybrid : isHybridBm(item)) && (
            <span className="rounded-md border border-warning/50 px-2 py-0.5 text-[11px] font-semibold text-warning">
              BM híbrida
            </span>
          )}
          {!offer && cur && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Flag code={cur} className="size-4" />
              {cur}
            </span>
          )}
        </div>
      </div>
      <div className="bmx-actions-sm mt-3 grid grid-cols-[auto_minmax(0,1fr)_auto] gap-2">
        <Button
          type="button"
          size="icon"
          className="bmx-btn-ico shrink-0"
          title="Visualizar resumo"
          aria-label={`Visualizar resumo de ${item.title}`}
          onClick={() => {
            setPreviewOpen(true);
            trackEvent("click", {
              element: "bms:preview",
              entityType: "bm",
              entityId: String(item.id),
            });
          }}
        >
          <Eye className="size-4" />
        </Button>
        {isDemo ? (
          <Button type="button" className="bmx-btn" onClick={() => setPreviewOpen(true)}>
            Ver detalhes <ArrowRight className="size-4" />
          </Button>
        ) : (
          <Button asChild className="bmx-btn">
            <Link
              to="/bms-com-gastos/$slug"
              params={{ slug: item.slug }}
              aria-label={`Ver detalhes de ${item.title}`}
              title="Ver detalhes"
              data-track="bms:detalhes"
            >
              <span className={compact ? "sr-only sm:not-sr-only" : ""}>Ver detalhes</span>
              <ArrowRight className="size-4 shrink-0" />
            </Link>
          </Button>
        )}
        {canBuyOnSite(item) ? (
          <Button
            type="button"
            size="icon"
            className="bmx-btn-ico"
            title={viewAs ? VIEW_READ_ONLY : "Adicionar ao carrinho"}
            aria-label={`Adicionar ${item.title} ao carrinho`}
            disabled={Boolean(viewAs) || buy.inCart(item.id)}
            onClick={() => buy.add(item)}
          >
            <ShoppingCart className="size-4" />
          </Button>
        ) : (
          <a
            className="bmx-btn-ico bmx-wa"
            aria-label={`Negociar ${item.title} pelo WhatsApp`}
            href={bmWhatsappLink(links.whatsapp, item.title)}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle className="size-4" />
          </a>
        )}
      </div>
    </article>
  );
}
