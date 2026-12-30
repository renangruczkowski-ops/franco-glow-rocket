import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  BadgeCheck,
  ChevronDown,
  Eye,
  Globe,
  MessageCircle,
  ShoppingCart,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useBmCart } from "@/lib/bm-cart";
import { useCart } from "@/lib/cart-context";
import { useSiteLinks } from "@/lib/site-config";
import { useViewAsUserId, readViewAsUserId } from "@/lib/view-mode";
import { VIEW_READ_ONLY } from "@/lib/storefront-view-policy";
import {
  bmCycleLabel,
  bmDebtLabel,
  isHybridBm,
  assetTypeLabel,
  bmInfoLines,
  bmWhatsappLink,
  canBuyOnSite,
  discountPercent,
  effectivePriceCents,
  formatBmPrice,
  formatMoney,
  generateMetaDescription,
  metaSummary,
  promoActive,
  type BmStockItem,
} from "@/lib/bm-stock";

export function BmPrice({ item, large = false }: { item: BmStockItem; large?: boolean }) {
  const promo = promoActive(item);
  const price = effectivePriceCents(item);
  if (price === null)
    return <p className="text-sm font-semibold text-muted-foreground">Consulte</p>;
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <span
        className={`font-display font-semibold text-brand-light ${large ? "text-3xl" : "text-xl"}`}
      >
        {formatBmPrice(price)}
      </span>
      {promo && (
        <>
          <span className="text-sm text-muted-foreground line-through">
            {formatBmPrice(item.price_cents)}
          </span>
          <Badge className="bg-destructive text-destructive-foreground">
            -{discountPercent(item.price_cents, item.promo_price_cents)}%
          </Badge>
        </>
      )}
    </div>
  );
}

export function BmBadges({ item }: { item: BmStockItem }) {
  const s = item.asset_type === "meta_ads" ? metaSummary(item.details ?? {}) : null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {item.status === "published" &&
        (item.sale_mode === "ready_delivery" ? (
          <Badge variant="outline" className="gap-1 border-success/50 text-success">
            <Zap className="size-3" />
            Compra no site
          </Badge>
        ) : (
          <Badge variant="outline" className="gap-1 border-brand/50 text-brand-light">
            <MessageCircle className="size-3" />
            Compra pelo WhatsApp
          </Badge>
        ))}
      {item.details?.data_pending && (
        <Badge variant="outline" className="border-warning/50 text-warning">
          Dados pendentes
        </Badge>
      )}
      {item.year && <Badge variant="outline">{item.year}</Badge>}
      {item.verified && (
        <Badge variant="outline" className="gap-1 border-brand/50 text-brand-light">
          <BadgeCheck className="size-3" />
          {item.asset_type === "meta_ads" ? "BM verificada" : "Verificação anunciante"}
        </Badge>
      )}
      {isHybridBm(item) && (
        <Badge variant="outline" className="border-warning/50 text-warning">
          BM híbrida
        </Badge>
      )}
      {item.tier && <Badge variant="outline">Tier {item.tier}</Badge>}
      {s?.mixedStatus && (
        <Badge variant="outline" className="border-warning/50 text-warning">
          Contas com status misto
        </Badge>
      )}
      {item.status === "sold" && <Badge variant="destructive">Vendido</Badge>}
    </div>
  );
}

/** Campos principais conforme a categoria. */
export function bmSpecs(item: BmStockItem): Array<{ label: string; value: string }> {
  const d = item.details ?? {};
  if (item.asset_type === "meta_ads") {
    const s = metaSummary(d);
    return [
      {
        label: "Gastos totais",
        value:
          s.totalSpend == null
            ? "Não informado"
            : formatMoney(s.totalSpend, (d.currency || "BRL").toUpperCase()),
      },
      { label: "Ano", value: item.year ? String(item.year) : "Não informado" },
      { label: "Verificação", value: item.verified ? "Verificada" : "Não verificada" },
      {
        label: "Contas de anúncio",
        value: s.accountCount ? String(s.accountCount) : "Não informado",
      },
      { label: "Ciclo total", value: bmCycleLabel(item) },
      { label: "Dívida", value: bmDebtLabel(item) },
    ];
  }
  if (item.asset_type === "google_ads") {
    return [
      { label: "Gasto", value: formatMoney(d.total_spend ?? null) },
      { label: "Ano", value: item.year ? String(item.year) : "—" },
      { label: "Saldo", value: formatMoney(d.balance ?? null) },
      { label: "Nicho", value: d.niche || "—" },
      { label: "Ciclo", value: d.cycle || "—" },
    ];
  }
  return (d.attributes ?? []).slice(0, 5).map((a) => ({ label: a.label, value: a.value }));
}

export function BmSpecGrid({ item, limit }: { item: BmStockItem; limit?: number }) {
  const specs = bmSpecs(item).slice(0, limit);
  if (!specs.length) return null;
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {specs.map((s) => (
        <div
          key={s.label}
          className="rounded-md border border-border bg-background-secondary px-3 py-2"
        >
          <dt className="text-[11px] uppercase text-muted-foreground">{s.label}</dt>
          <dd className="truncate text-sm font-semibold">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Descrição completa: bloco gerado (só quando há contas cadastradas) seguido da descrição manual. */
export function bmFullDescription(item: BmStockItem): string {
  const generated =
    item.asset_type === "meta_ads" && (item.details?.accounts ?? []).length > 0
      ? generateMetaDescription(item)
      : "";
  return [generated, bmInfoLines(item.info).join("\n")].filter(Boolean).join("\n\n");
}

export function useBmBuy() {
  const cart = useBmCart();
  const { setOpen } = useCart();
  const navigate = useNavigate();
  return {
    add: (item: BmStockItem) => {
      if (cart.add(item)) {
        setOpen(true);
        toast.success("Adicionado ao carrinho.");
      }
    },
    /** Comprar no site: vai direto ao checkout só com este item; o carrinho não é alterado. */
    buyNow: (item: BmStockItem) => {
      if (readViewAsUserId()) return;
      if (!canBuyOnSite(item) || effectivePriceCents(item) === null) {
        toast.error("Este ativo não está disponível para compra.");
        return;
      }
      void navigate({ to: "/bms-com-gastos/checkout", search: { itens: item.id } });
    },
    inCart: cart.has,
  };
}

export function BmCard({ item }: { item: BmStockItem }) {
  const viewAs = useViewAsUserId();
  const [more, setMore] = useState(false);
  const [quick, setQuick] = useState(false);
  const buy = useBmBuy();
  const extra = bmFullDescription(item);
  const links = useSiteLinks();
  return (
    <article className="flex flex-col rounded-lg border border-border bg-surface p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-light">
          {assetTypeLabel(item.asset_type)}
        </p>
        {item.offer_of_day && (
          <Badge className="bg-brand text-primary-foreground">Oferta do Dia</Badge>
        )}
      </div>
      <h2 className="mt-2 font-display text-sm font-semibold leading-5">{item.title}</h2>
      <div className="mt-3">
        <BmBadges item={item} />
      </div>
      <div className="mt-3">
        <BmSpecGrid item={item} limit={item.asset_type === "meta_ads" ? 3 : 4} />
      </div>
      {extra && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setMore((v) => !v)}
            className="flex items-center gap-1 text-xs font-semibold text-brand-light"
            aria-expanded={more}
          >
            {more ? "Mostrar menos" : "Mostrar mais"}
            <ChevronDown className={`size-3 transition-transform ${more ? "rotate-180" : ""}`} />
          </button>
          {more && (
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-background-secondary p-3 font-sans text-xs leading-5 text-muted-foreground">
              {extra}
            </pre>
          )}
        </div>
      )}
      <div className="mt-auto pt-4">
        <BmPrice item={item} />
      </div>
      <div className="mt-3 grid grid-cols-[auto_1fr_auto] gap-2">
        <Button
          size="icon"
          variant="outline"
          aria-label={`Visualização rápida de ${item.title}`}
          onClick={() => setQuick(true)}
        >
          <Eye />
        </Button>
        <Button asChild variant="outline">
          <Link to="/bms-com-gastos/$slug" params={{ slug: item.slug }}>
            Ver detalhes
          </Link>
        </Button>
        {canBuyOnSite(item) ? (
          <Button
            size="icon"
            aria-label={`Adicionar ${item.title} ao carrinho`}
            title={viewAs ? VIEW_READ_ONLY : undefined}
            disabled={Boolean(viewAs) || buy.inCart(item.id)}
            onClick={() => buy.add(item)}
          >
            <ShoppingCart />
          </Button>
        ) : (
          <Button
            asChild
            size="icon"
            variant="outline"
            aria-label={`Negociar ${item.title} pelo WhatsApp`}
          >
            <a href={bmWhatsappLink(links.whatsapp, item.title)} target="_blank" rel="noreferrer">
              <MessageCircle />
            </a>
          </Button>
        )}
      </div>
      <Dialog open={quick} onOpenChange={setQuick}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{item.title}</DialogTitle>
          </DialogHeader>
          <BmBadges item={item} />
          <BmSpecGrid item={item} />
          {extra && (
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-background-secondary p-3 font-sans text-xs leading-5 text-muted-foreground">
              {extra}
            </pre>
          )}
          <BmPrice item={item} />
          <BmBuyActions item={item} whatsapp={links.whatsapp} />
        </DialogContent>
      </Dialog>
    </article>
  );
}

export function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return null;
  const ms = Math.max(0, new Date(to).getTime() - now);
  const h = Math.floor(ms / 3.6e6),
    m = Math.floor((ms % 3.6e6) / 6e4),
    s = Math.floor((ms % 6e4) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="font-mono text-sm font-semibold tabular-nums" aria-label="Tempo restante">
      {pad(h)}:{pad(m)}:{pad(s)}
    </span>
  );
}

export function BmCartLink() {
  const viewAs = useViewAsUserId();
  const { lines } = useBmCart();
  if (viewAs)
    return (
      <Button disabled title={VIEW_READ_ONLY} variant="outline">
        <ShoppingCart className="size-4" />
        Carrinho
      </Button>
    );
  return (
    <Button asChild variant="outline" className="relative">
      <Link to="/bms-com-gastos/carrinho">
        <ShoppingCart className="size-4" />
        Carrinho
        {lines.length > 0 && (
          <span className="ml-1 rounded-full bg-brand px-1.5 text-xs text-primary-foreground">
            {lines.length}
          </span>
        )}
      </Link>
    </Button>
  );
}

/** Escolha de compra: "Comprar no site" (checkout só com este item) ou "Negociar pelo WhatsApp". */
export function BmBuyChoice({
  item,
  whatsapp,
  open,
  onOpenChange,
}: {
  item: BmStockItem;
  whatsapp: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const buy = useBmBuy();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Como você prefere comprar?</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              buy.buyNow(item);
            }}
            className="flex items-start gap-3 rounded-lg border border-border bg-background-secondary p-4 text-left transition-colors hover:border-brand"
          >
            <Globe className="mt-0.5 size-5 shrink-0 text-brand-light" />
            <span>
              <span className="block font-semibold">Comprar no site</span>
              <span className="text-sm text-muted-foreground">
                Vai direto ao checkout só com este produto.
              </span>
            </span>
          </button>
          <a
            href={bmWhatsappLink(whatsapp, item.title)}
            target="_blank"
            rel="noreferrer"
            onClick={() => onOpenChange(false)}
            className="flex items-start gap-3 rounded-lg border border-border bg-background-secondary p-4 text-left transition-colors hover:border-brand"
          >
            <MessageCircle className="mt-0.5 size-5 shrink-0 text-success" />
            <span>
              <span className="block font-semibold">Negociar pelo WhatsApp</span>
              <span className="text-sm text-muted-foreground">
                Fale com o suporte sobre este produto.
              </span>
            </span>
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Botões de compra conforme o tipo de venda do produto. */
export function BmBuyActions({
  item,
  whatsapp,
  large = false,
}: {
  item: BmStockItem;
  whatsapp: string;
  large?: boolean;
}) {
  const viewAs = useViewAsUserId();
  const buy = useBmBuy();
  const [choice, setChoice] = useState(false);
  const h = large ? "h-11" : "";
  if (viewAs)
    return (
      <>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button disabled title={VIEW_READ_ONLY} className={h}>
            Comprar Agora
          </Button>
          <Button disabled title={VIEW_READ_ONLY} variant="outline" className={h}>
            Adicionar ao carrinho
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{VIEW_READ_ONLY}</p>
      </>
    );
  if (item.status === "sold")
    return (
      <p className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">
        Este ativo já foi vendido e não pode ser comprado.
      </p>
    );
  if (!canBuyOnSite(item)) {
    return (
      <div className="space-y-2">
        <Button asChild className={`w-full ${h}`}>
          <a href={bmWhatsappLink(whatsapp, item.title)} target="_blank" rel="noreferrer">
            <MessageCircle />
            Comprar pelo WhatsApp
          </a>
        </Button>
        <p className="text-xs text-muted-foreground">
          Disponibilidade, negociação e entrega deste produto são tratadas pelo suporte no WhatsApp.
        </p>
      </div>
    );
  }
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button className={h} onClick={() => setChoice(true)}>
          Comprar Agora
        </Button>
        <Button
          className={h}
          variant="outline"
          disabled={buy.inCart(item.id)}
          onClick={() => buy.add(item)}
        >
          {buy.inCart(item.id) ? "Já está no carrinho" : "Adicionar ao carrinho"}
        </Button>
      </div>
      <BmBuyChoice item={item} whatsapp={whatsapp} open={choice} onOpenChange={setChoice} />
    </>
  );
}
