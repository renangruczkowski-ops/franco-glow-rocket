import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Info, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { BmBadges, BmBuyActions, BmCartLink, BmPrice, BmSpecGrid } from "@/components/bm-store";
import { BmPremiumCard, MetaMark, currencyOf, flagOf, typeIcon } from "@/components/bms/bm-premium";
import { getPublicBmBySlug, getPublicBmStock } from "@/lib/bm-stock.functions";
import {
  bmDebtLabel,
  assetTypeLabel,
  bmInfoLines,
  bmWhatsappLink,
  formatMoney,
  generateMetaDescription,
  metaSummary,
  parseFaq,
  type BmStockItem,
} from "@/lib/bm-stock";
import { useSiteLinks, useSiteText } from "@/lib/site-config";

export const Route = createFileRoute("/bms-com-gastos/$slug")({
  head: () => ({
    meta: [
      { title: "Detalhes do ativo | BMs com Gastos | Franco Contingência" },
      { name: "description", content: "Especificações, contas e condições do ativo selecionado." },
      { property: "og:title", content: "Detalhes do ativo | Franco Contingência" },
      { property: "og:description", content: "Especificações completas do ativo." },
      { property: "og:type", content: "product" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProductPage,
});

function ProductPage() {
  const { slug } = Route.useParams();
  const fetchOne = useServerFn(getPublicBmBySlug);
  const fetchAll = useServerFn(getPublicBmStock);
  const q = useQuery({ queryKey: ["bm-item", slug], queryFn: () => fetchOne({ data: { slug } }) });
  const all = useQuery({ queryKey: ["bm-stock"], queryFn: () => fetchAll(), staleTime: 60 * 1000 });
  const links = useSiteLinks();
  const banner = useSiteText(
    "bms.delivery_banner",
    "A entrega é feita pelo WhatsApp após a confirmação do pagamento. Fale com a equipe e envie o seu e-mail para receber o link de convite.",
  );
  const item = q.data;
  const related = (all.data ?? [])
    .filter(
      (r) =>
        item &&
        r.id !== item.id &&
        (r.asset_type === item.asset_type ||
          (currencyOf(item) && currencyOf(r) === currencyOf(item))),
    )
    .slice(0, 6);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-6 lg:px-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link to="/bms-com-gastos">
              <ArrowLeft />
              Voltar ao catálogo
            </Link>
          </Button>
          <BmCartLink />
        </div>
        {banner && (
          <div className="mb-5 flex gap-3 rounded-lg border border-brand/40 bg-accent/40 p-4 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-brand-light" />
            <div>
              <p className="font-semibold">Entrega e liberação do acesso</p>
              <p className="mt-1 whitespace-pre-line text-muted-foreground">{banner}</p>
            </div>
          </div>
        )}
        {q.isLoading ? (
          <div className="h-96 animate-pulse rounded-lg border border-border bg-surface" />
        ) : q.isError ? (
          <p className="rounded-lg border border-destructive/40 bg-surface p-6 text-sm text-destructive">
            Não foi possível carregar este produto agora.
          </p>
        ) : !item ? (
          <Unavailable
            title="Produto não encontrado"
            text="Este ativo não existe ou ainda não foi publicado."
          />
        ) : (
          <Detail item={item} whatsapp={links.whatsapp} />
        )}
        {item && related.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-3 font-display text-xl font-semibold">Produtos semelhantes</h2>
            <div className="bmx-offer-grid grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {related.map((r, i) => (
                <BmPremiumCard key={r.id} item={r} index={i} />
              ))}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

function Unavailable({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface p-8 text-center">
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      <Button asChild className="mt-6">
        <Link to="/bms-com-gastos">Ver catálogo</Link>
      </Button>
    </div>
  );
}

function Detail({ item, whatsapp }: { item: BmStockItem; whatsapp: string }) {
  const [tab, setTab] = useState<"desc" | "faq">("desc");
  const faqText = useSiteText("bms.faq", "");
  const faq = parseFaq(faqText);
  const isMeta = item.asset_type === "meta_ads";
  const s = isMeta ? metaSummary(item.details ?? {}) : null;
  const hasAccounts = (item.details?.accounts ?? []).length > 0;
  const generated =
    isMeta && hasAccounts && !item.details?.from_info ? generateMetaDescription(item) : "";
  const manual = bmInfoLines(item.info);
  const cur = (item.details?.currency || "BRL").toUpperCase();

  return (
    <>
      <article className="bmx-hero">
        <div className="bmx-hero-grid" aria-hidden="true" />
        <div className="relative z-10 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div>
            <div className="flex items-center gap-4">
              <span className="bmx-logo">
                {isMeta ? (
                  <MetaMark className="h-8 w-14 text-meta" />
                ) : (
                  (() => {
                    const I = typeIcon(item.asset_type);
                    return <I className="size-7" />;
                  })()
                )}
              </span>
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-light">
                  // {assetTypeLabel(item.asset_type)}
                  {currencyOf(item) && ` · ${flagOf(currencyOf(item))} ${currencyOf(item)}`}
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold sm:text-3xl">{item.title}</h1>
              </div>
            </div>
            <div className="mt-3">
              <BmBadges item={item} />
            </div>
            <div className="mt-5">
              <BmSpecGrid item={item} />
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-background/60 p-5 backdrop-blur">
            <BmPrice item={item} large />
            <div className="mt-4">
              <BmBuyActions item={item} whatsapp={whatsapp} large />
            </div>
          </div>
        </div>
      </article>

      <div role="tablist" className="mt-6 flex gap-2 border-b border-border">
        {(
          [
            ["desc", "Descrição"],
            ["faq", "Perguntas frequentes"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? "border-brand text-foreground" : "border-transparent text-muted-foreground"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === "desc" ? (
        <div className="mt-5 space-y-6">
          <section className="rounded-lg border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">Sobre este produto</h2>
            {generated && (
              <pre className="mt-3 whitespace-pre-wrap rounded-md bg-background-secondary p-3 font-sans text-xs leading-5">
                {generated}
              </pre>
            )}
            {manual.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm leading-6 text-muted-foreground">
                {manual.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            )}
            {!generated && manual.length === 0 && (
              <p className="mt-3 text-sm text-muted-foreground">Sem descrição adicional.</p>
            )}
          </section>
          {isMeta && s && hasAccounts && (
            <section className="rounded-lg border border-border bg-surface p-5">
              <h2 className="font-display text-lg font-semibold">Informações Detalhadas</h2>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md bg-background-secondary p-3">
                  <dt className="text-[11px] uppercase text-muted-foreground">Contas</dt>
                  <dd className="font-semibold">{s.accountCount}</dd>
                </div>
                <div className="rounded-md bg-background-secondary p-3">
                  <dt className="text-[11px] uppercase text-muted-foreground">Gastos</dt>
                  <dd className="font-semibold">{formatMoney(s.totalSpend, cur)}</dd>
                </div>
                <div className="rounded-md bg-background-secondary p-3">
                  <dt className="text-[11px] uppercase text-muted-foreground">Dívida</dt>
                  <dd className="font-semibold">{bmDebtLabel(item)}</dd>
                </div>
              </dl>
              <ol className="mt-4 space-y-2">
                {(item.details.accounts ?? []).map((a, i) => (
                  <li key={i} className="rounded-md border border-border p-3 text-sm">
                    {!a.created ? (
                      <p className="font-medium text-muted-foreground">
                        Conta #{i + 1} — SLOT DISPONÍVEL PARA CRIAÇÃO // CONTA NÃO CRIADA
                      </p>
                    ) : (
                      <>
                        <p className="font-semibold">
                          {a.code || `CA${String(i + 1).padStart(2, "0")}`}{" "}
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            {a.active === false ? "Fechada" : "Ativa"}
                            {!item.details.from_info &&
                              (a.verified ? " · ✅ Verificada" : " · 🔴 Não verificada")}
                          </span>
                        </p>
                        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-3">
                          <Row
                            k="Gastos"
                            v={`${formatMoney(a.spend_origin ?? null, cur)}${a.spend_brl != null && cur !== "BRL" ? ` (${formatMoney(a.spend_brl)})` : ""}`}
                          />
                          {a.recent_spend_date && (
                            <Row k="Gastos recentes" v={a.recent_spend_date} />
                          )}
                          <Row
                            k="Limite"
                            v={a.unlimited ? "Ilimitada" : formatMoney(a.limit ?? null, cur)}
                          />
                          <Row k="Ciclo" v={a.cycle || "Sem ciclo"} />
                          {a.funding && (
                            <Row
                              k="Fundo"
                              v={
                                a.funding === "prepaid"
                                  ? "Pré-pago"
                                  : a.funding === "card"
                                    ? "Cartão"
                                    : "Sem fundo"
                              }
                            />
                          )}
                          {!item.details.from_info && (
                            <Row k="Linha de crédito" v={a.credit_line ? "Sim" : "Não"} />
                          )}
                          {!item.details.from_info && (
                            <Row k="Trava limite" v={a.limit_lock ? "Sim" : "Não"} />
                          )}
                          <Row k="Dívida" v={a.debt ? formatMoney(a.debt, cur) : "Sem dívida"} />
                          {!item.details.from_info && (
                            <Row k="Cobrança recente" v={a.recent_charge ? "Sim" : "Não"} />
                          )}
                          {!item.details.from_info && (
                            <Row k="Isenta 12%" v={a.tax_exempt ? "Sim" : "Não"} />
                          )}
                          {a.balance != null && <Row k="Saldo" v={formatMoney(a.balance, cur)} />}
                        </dl>
                        {a.notes && <p className="mt-2 text-xs">{a.notes}</p>}
                      </>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}
          {isMeta && !hasAccounts && (
            <section className="rounded-lg border border-dashed border-border bg-surface p-5">
              <h2 className="font-display text-lg font-semibold">Contas de anúncio</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Os detalhes de cada conta de anúncio ainda não foram informados para este ativo.
                Fale com a equipe para receber as informações antes de comprar.
              </p>
            </section>
          )}
          {!isMeta &&
            item.asset_type !== "google_ads" &&
            (item.details.attributes ?? []).length > 0 && (
              <section className="rounded-lg border border-border bg-surface p-5">
                <h2 className="font-display text-lg font-semibold">Informações Detalhadas</h2>
                <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                  {item.details.attributes!.map((a, i) => (
                    <Row key={i} k={a.label} v={a.value} />
                  ))}
                </dl>
              </section>
            )}
        </div>
      ) : (
        <section className="mt-5 space-y-3">
          {faq.length ? (
            faq.map((f, i) => (
              <details key={i} className="rounded-lg border border-border bg-surface p-4">
                <summary className="cursor-pointer font-medium">{f.q}</summary>
                <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{f.a}</p>
              </details>
            ))
          ) : (
            <div className="rounded-lg border border-border bg-surface p-5 text-sm text-muted-foreground">
              Tem alguma dúvida?{" "}
              <a
                className="inline-flex items-center gap-1 font-semibold text-brand-light"
                href={bmWhatsappLink(whatsapp, item.title)}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="size-4" />
                Fale com a equipe
              </a>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt>{k}</dt>
      <dd className="text-right font-medium text-foreground">{v}</dd>
    </div>
  );
}
