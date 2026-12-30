import { useEffect, useMemo, useState } from "react";
import { OfferConveyor } from "./offer-conveyor";
import { OFFER_CAROUSEL_KEY, parseOfferCarousel } from "@/lib/offer-carousel";
import { useSiteSettings } from "@/lib/site-config";
import { Copy, Check, Flame, Wallet, ShieldCheck, Zap, Clock3 } from "lucide-react";
import { toast } from "sonner";
import { BmBanner, BmPremiumCard } from "@/components/bms/bm-premium";
import { discountPercent, formatBmPrice, promoActive, type BmStockItem } from "@/lib/bm-stock";
import { selectDailyOffers } from "@/lib/daily-offers";
import { Button } from "@/components/ui/button";

/** Fim da campanha Queima de Estoque: 31/10/2026 23:59:59 (Brasília). */
export const STOCK_BURN_END = "2026-10-31T23:59:59-03:00";
export const STOCK_BURN_COUPON = "FRANCO10";
/** Desconto máximo anunciado na Queima de Estoque: vale para o título e para a arte, então nunca pode divergir. */
export const STOCK_BURN_MAX_OFF = 25;

function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}
const pad = (n: number) => String(n).padStart(2, "0");

function endOfDayBrasilia(now: number) {
  const d = new Date(now - 3 * 3600_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59) + 3 * 3600_000;
}

export function StockBurnBanner() {
  const now = useNow();
  const [copied, setCopied] = useState(false);
  const end = new Date(STOCK_BURN_END).getTime();
  if (now !== null && now > end) return null;
  const left = now === null ? 0 : Math.max(0, end - now);
  const d = Math.floor(left / 86400_000),
    h = Math.floor(left / 3600_000) % 24,
    m = Math.floor(left / 60_000) % 60,
    s = Math.floor(left / 1000) % 60;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(STOCK_BURN_COUPON);
      setCopied(true);
      toast.success("Cupom copiado");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar. Use o código FRANCO10.");
    }
  };
  return (
    <section aria-label="Queima de estoque" className="burn-border mt-4 rounded-2xl p-[1.5px]">
      <div className="grid gap-4 rounded-2xl bg-surface/95 px-4 py-4 sm:px-6 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center">
        <span className="burn-pulse inline-flex w-fit items-center gap-2 rounded-full brand-gradient px-3 py-1.5 text-[11px] font-extrabold tracking-[0.18em] text-primary-foreground">
          <span className="size-2 rounded-full bg-warning" />
          OUTUBRO
        </span>
        <div className="min-w-0">
          <h2 className="burn-shine text-lg font-black uppercase tracking-tight sm:text-2xl">
            Queima de estoque rolando agora{" "}
            <Flame className="inline size-5 fill-warning text-warning sm:size-6" aria-hidden />
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            BMs já abaixo do preço de mercado + mais{" "}
            <strong className="text-foreground">10% OFF</strong> com o cupom{" "}
            <span className="rounded-md border border-warning/50 bg-warning/10 px-2 py-0.5 font-mono text-xs font-bold text-warning">
              {STOCK_BURN_COUPON}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-col items-start">
            <span className="text-xs font-black uppercase tracking-wider text-foreground">
              Válido até <span className="text-brand-light">31/10</span>
            </span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              termina em
            </span>
          </div>
          <span
            className="burn-timer burn-pulse flex items-baseline gap-1 rounded-xl px-4 py-2 font-mono text-2xl font-black tabular-nums sm:text-3xl"
            aria-live="off"
          >
            {d}
            <small className="text-sm font-bold opacity-70">d</small> {pad(h)}:{pad(m)}:{pad(s)}
          </span>
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-2 rounded-lg brand-gradient px-4 py-2 text-sm font-bold text-primary-foreground brand-shadow transition hover:brightness-110"
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Copiado" : "Copiar cupom"}
          </button>
        </div>
      </div>
    </section>
  );
}

export function DailyOffers({ items }: { items: BmStockItem[] }) {
  const now = useNow();
  const [copied, setCopied] = useState(false);
  const settings = useSiteSettings();
  const carouselSettings = useMemo(
    () => parseOfferCarousel(settings[OFFER_CAROUSEL_KEY]),
    [settings],
  );
  // Liberação autorizada pelo dono (28/10): ofertas da semana visíveis no site no ar.
  const offers = useMemo(() => selectDailyOffers(items), [items]);
  const end = new Date(STOCK_BURN_END).getTime();
  // Campanha encerrada em 31/10 23:59 (Brasília): o preview de ofertas some do site.
  if (now !== null && now > end) return null;
  if (offers.length === 0) return null;
  const left = now === null ? 0 : Math.max(0, end - now);
  const dd = Math.floor(left / 86400_000),
    hh = Math.floor(left / 3600_000) % 24,
    mm = Math.floor(left / 60_000) % 60,
    ss = Math.floor(left / 1000) % 60;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(STOCK_BURN_COUPON);
      setCopied(true);
      toast.success("Cupom copiado");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar. Use o código FRANCO10.");
    }
  };
  return (
    <section aria-label="Ofertas da semana" className="daily-offers mt-6">
      <div>
        <header className="daily-heading">
          <div className="daily-heading-title">
            <span className="daily-flame">
              <Flame aria-hidden />
            </span>
            <div>
              <h2>Ofertas da semana</h2>
              <p>Preços abaixo do mercado + 10% OFF com o cupom.</p>
            </div>
          </div>
          <div className="daily-heading-tools">
            <span className="daily-timer">
              <Clock3 className="size-5" aria-hidden />
              <span>
                Válido até <strong className="text-[14px]">31/10</strong> · termina em
              </span>
              <strong>
                {dd}
                <small className="text-sm font-bold opacity-70">d</small> {pad(hh)}:{pad(mm)}:
                {pad(ss)}
              </strong>
            </span>
            <button
              type="button"
              onClick={copy}
              className="daily-coupon"
              aria-label={`Copiar cupom ${STOCK_BURN_COUPON} de 10% de desconto`}
            >
              <span className="daily-coupon-label">
                <span className="daily-coupon-word">Cupom </span>
                <strong className="daily-coupon-code">{STOCK_BURN_COUPON}</strong> · 10% OFF
              </span>
              <span className="daily-coupon-copy">
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {copied ? "Copiado" : "Copiar"}
              </span>
            </button>
          </div>
        </header>
        <div className="mt-5">
          <OfferConveyor settings={carouselSettings} controls>
            {offers.map((item, i) => (
              <div key={item.id} data-offer-id={item.id} className="daily-slide relative min-w-0">
                {promoActive(item) && (
                  <span className="absolute right-3 top-0 z-10 rounded-full bg-success px-2.5 py-1 text-xs font-black text-background">
                    -{discountPercent(item.price_cents, item.promo_price_cents)}%
                  </span>
                )}
                <BmPremiumCard item={item} index={i} offer />
                {promoActive(item) && (
                  <p className="mt-2 text-center text-xs font-semibold text-success">
                    Economize{" "}
                    {formatBmPrice((item.price_cents ?? 0) - (item.promo_price_cents ?? 0))} + 10%
                    com FRANCO10
                  </p>
                )}
              </div>
            ))}
          </OfferConveyor>
        </div>
      </div>
    </section>
  );
}

/** Arte da Queima de Estoque no mesmo formato do banner de BMs, com cores próprias (âmbar/laranja). */
export function BurnHero() {
  const now = useNow();
  const [copied, setCopied] = useState(false);
  const end = new Date(STOCK_BURN_END).getTime();
  // Campanha encerrada em 31/10 23:59 (Brasília): a arte da Queima não aparece mais.
  if (now !== null && now > end) return null;
  const left = now === null ? 0 : Math.max(0, end - now);
  const d = Math.floor(left / 86400_000),
    h = Math.floor(left / 3600_000) % 24,
    m = Math.floor(left / 60_000) % 60,
    s = Math.floor(left / 1000) % 60;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(STOCK_BURN_COUPON);
      setCopied(true);
      toast.success("Cupom copiado");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar. Use o código FRANCO10.");
    }
  };
  const perks: [typeof Wallet, string][] = [
    [Wallet, "Preço abaixo do mercado"],
    [Zap, "Ativos com gasto real"],
    [ShieldCheck, "Estoque limitado"],
    [Clock3, "Só até 31/10"],
  ];
  return (
    <section aria-label="Queima de estoque de BMs" className="bmx-hero bmx-hero-burn">
      <div className="bmx-hero-grid" aria-hidden="true" />
      <div className="bmx-beam" aria-hidden="true" />
      <div className="relative z-10 grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-warning">
            // Queima de estoque
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-5xl">
            Ativos com gastos
            <br />
            <span className="burn-shine text-warning">até {STOCK_BURN_MAX_OFF}% OFF</span>{" "}
            <Flame className="inline size-6 fill-warning text-warning" aria-hidden />
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
            BMs selecionadas com preço abaixo do mercado e mais{" "}
            <strong className="text-foreground">10% OFF</strong> com o cupom{" "}
            <span className="rounded-md border border-warning/50 bg-warning/10 px-2 py-0.5 font-mono text-xs font-bold text-warning">
              {STOCK_BURN_COUPON}
            </span>
            .
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span className="burn-timer burn-pulse flex items-baseline gap-1 rounded-xl px-4 py-2 font-mono text-xl font-black tabular-nums">
              {d}
              <small className="text-xs font-bold opacity-70">d</small> {pad(h)}:{pad(m)}:{pad(s)}
            </span>
            <button
              type="button"
              onClick={copy}
              className="burn-yellow burn-pulse inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-black transition hover:brightness-110"
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copiado" : `Copiar ${STOCK_BURN_COUPON}`}
            </button>
          </div>
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {perks.map(([I, l]) => (
              <li key={l} className="flex items-center gap-2 text-xs font-medium">
                <span className="bmx-ico bmx-p1">
                  <I className="size-4" />
                </span>
                {l}
              </li>
            ))}
          </ul>
        </div>
        {/* Arte decorativa da Queima: números ilustrativos, não ligados a uma BM real. */}
        <div className="bmx-art" aria-hidden="true">
          <div className="bmx-orb" />
          <div className="bmx-orb bmx-orb2" />
          <div className="bmx-chart">
            <small>Queima hoje</small>
            <b>até -{STOCK_BURN_MAX_OFF}%</b>
            <em>🔥 estoque limitado</em>
            <span className="bars">
              {[40, 28, 55, 70, 48, 88].map((h, i) => (
                <i key={i} style={{ height: `${h}%` }} />
              ))}
            </span>
          </div>
          <div className="bmx-tile">
            <Flame className="size-20 text-warning" />
          </div>
          <div className="bmx-float bmx-f1">
            <small>Cupom extra</small>
            <b>+10% OFF</b>
          </div>
          <div className="bmx-float bmx-f2">
            <small>Cupom</small>
            <b>{STOCK_BURN_COUPON}</b>
          </div>
          <div className="bmx-float bmx-f3">
            <small>Válido até</small>
            <b>31/10</b>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Alterna a arte da Queima e a arte de BMs a cada 9s, deslizando para o lado; a Queima abre primeiro. */
export function RotatingBanner({ items }: { items: BmStockItem[] }) {
  const now = useNow();
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % 2), 9000);
    return () => clearInterval(t);
  }, []);
  // Queima encerrada: fica só a arte de BMs, sem alternância.
  if (now !== null && now > new Date(STOCK_BURN_END).getTime()) return <BmBanner items={items} />;
  const panes = [
    { key: "burn", node: <BurnHero /> },
    { key: "bms", node: <BmBanner items={items} /> },
  ];
  return (
    <div className="bmx-rotator">
      {panes.map((p, i) => (
        <div
          key={p.key}
          className={
            i === idx
              ? "bmx-rot-pane is-on"
              : i === (idx + 1) % panes.length
                ? "bmx-rot-pane is-next"
                : "bmx-rot-pane"
          }
          aria-hidden={i !== idx}
        >
          {p.node}
        </div>
      ))}
    </div>
  );
}
