import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ChevronDown,
  Copy,
  Eye,
  Filter,
  Headphones,
  LayoutGrid,
  MoreVertical,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  listMyAssets,
  listMyReplacements,
  revealMyAsset,
  type AssetCategory,
  type AssetRow,
  type ReplacementEntry,
} from "@/lib/assets.functions";
import {
  REPLACEMENT_STAGE_LABEL,
  stageDateTime,
  type ReplacementStage,
} from "@/lib/replacement-status";
import {
  AssetLogo,
  CATEGORIES,
  CATEGORY_META,
  FacebookF,
  GoogleG,
  TikTokMark,
} from "@/components/assets/asset-logos";
import { MetaMark } from "@/components/bms/bm-premium";
import { ProxyTestDialog } from "@/components/proxy-test-dialog";
import { ProxyRenewDialog } from "@/components/proxy-renew-dialog";
import { GiftTag } from "@/components/courtesy-banner";
import { useAdminIdentity } from "@/lib/use-admin-identity";

export const Route = createFileRoute("/_dashboard/dashboard/ativos")({
  head: () => ({
    meta: [
      { title: "Central de ativos | Franco Contingência" },
      {
        name: "description",
        content: "Todos os seus ativos adquiridos na Franco Contingência em um só lugar.",
      },
      { property: "og:title", content: "Central de ativos | Franco Contingência" },
      {
        property: "og:description",
        content: "Acesse e acompanhe BMs, perfis, contas e proxies adquiridos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AssetsCenter,
});

type Tab = "all" | AssetCategory;
type StatusF = "all" | "ok" | "pending" | "expired";
type PeriodF = "all" | "30" | "90" | "365";

const fmtDate = (s: string) => new Date(s).toLocaleDateString("pt-BR");
const daysLeft = (s?: string | null) =>
  s ? Math.ceil((new Date(s).getTime() - Date.now()) / 86400000) : null;
const isOk = (r: AssetRow) => r.status === "delivered" || r.status === "active";
const copy = (v: string, what = "Copiado") =>
  navigator.clipboard.writeText(v).then(
    () => toast.success(what),
    () => toast.error("Não foi possível copiar."),
  );

function AssetsCenter() {
  const list = useServerFn(listMyAssets);
  const q = useQuery({ queryKey: ["my-assets"], queryFn: () => list() });
  const [tab, setTab] = useState<Tab>("all");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<StatusF>("all");
  const [period, setPeriod] = useState<PeriodF>("all");
  const [detail, setDetail] = useState<AssetRow | null>(null);
  const rows = useMemo(() => q.data ?? [], [q.data]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(CATEGORIES.map((k) => [k, { total: 0, ok: 0 }])) as Record<
      AssetCategory,
      { total: number; ok: number }
    >;
    for (const r of rows) {
      c[r.category].total++;
      if (isOk(r)) c[r.category].ok++;
    }
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const t = term.trim().toLowerCase();
    const since = period === "all" ? 0 : Date.now() - Number(period) * 86400000;
    return rows.filter(
      (r) =>
        (tab === "all" || r.category === tab) &&
        (status === "all" ||
          (status === "ok"
            ? isOk(r)
            : status === "pending"
              ? r.status === "pending" || r.status === "other"
              : r.status === "expired")) &&
        (!since || new Date(r.acquiredAt).getTime() >= since) &&
        (!t ||
          [
            r.name,
            r.ref,
            CATEGORY_META[r.category].label,
            CATEGORY_META[r.category].badge,
            r.location ?? "",
            r.protocol ?? "",
          ].some((v) => v.toLowerCase().includes(t))),
    );
  }, [rows, tab, term, status, period]);

  const activeFilters = (status !== "all" ? 1 : 0) + (period !== "all" ? 1 : 0);

  return (
    <div className="cax space-y-5">
      <Hero />
      <ReplacementPanel />

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {CATEGORIES.map((k) => (
          <button
            key={k}
            type="button"
            data-cat={k}
            aria-pressed={tab === k}
            onClick={() => setTab(tab === k ? "all" : k)}
            className="cax-sum"
          >
            <span className="cax-sum-logo">
              <AssetLogo category={k} className="size-7" />
            </span>
            <span className="min-w-0 text-left">
              <span className="cax-sum-label">{CATEGORY_META[k].label}</span>
              {q.isPending ? (
                <Skeleton className="mt-1 h-6 w-8" />
              ) : (
                <span className="block text-2xl font-bold leading-tight tabular-nums">
                  {counts[k].total}
                </span>
              )}
              {!q.isPending && counts[k].total > 0 && (
                <span className="cax-pill">
                  <i />
                  {counts[k].ok}{" "}
                  {k === "proxy"
                    ? counts[k].ok === 1
                      ? "ativa"
                      : "ativas"
                    : counts[k].ok === 1
                      ? "entregue"
                      : "entregues"}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>

      {/* Abas + busca + filtros */}
      <div className="cax-panel">
        <div className="flex flex-col gap-3 border-b border-border p-3 lg:flex-row lg:items-center">
          <div role="tablist" aria-label="Categorias" className="cax-tabs">
            {(["all", ...CATEGORIES] as Tab[]).map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className="cax-tab"
              >
                {k === "all" ? "Todos" : CATEGORY_META[k].tab} (
                {k === "all" ? rows.length : counts[k].total})
              </button>
            ))}
          </div>
          <div className="flex gap-2 lg:ml-auto">
            <label className="cax-search">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Buscar por nome, ID ou tipo..."
                aria-label="Buscar ativos"
              />
              {term && (
                <button type="button" onClick={() => setTerm("")} aria-label="Limpar busca">
                  <X className="size-4" />
                </button>
              )}
            </label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="h-10 shrink-0 gap-2">
                  <Filter className="size-4" />
                  Filtros{activeFilters > 0 && <span className="cax-count">{activeFilters}</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-4">
                <FilterGroup
                  label="Status"
                  value={status}
                  onChange={(v) => setStatus(v as StatusF)}
                  options={[
                    ["all", "Todos"],
                    ["ok", "Entregues / ativos"],
                    ["pending", "Em andamento"],
                    ["expired", "Vencidos"],
                  ]}
                />
                <FilterGroup
                  label="Aquisição"
                  value={period}
                  onChange={(v) => setPeriod(v as PeriodF)}
                  options={[
                    ["all", "Qualquer data"],
                    ["30", "Últimos 30 dias"],
                    ["90", "Últimos 90 dias"],
                    ["365", "Último ano"],
                  ]}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  disabled={!activeFilters}
                  onClick={() => {
                    setStatus("all");
                    setPeriod("all");
                  }}
                >
                  Limpar filtros
                </Button>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {q.isPending ? (
          <div className="space-y-2 p-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : q.isError ? (
          <div className="p-10 text-center">
            <p className="font-semibold">Não foi possível carregar seus ativos.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Verifique sua conexão e tente de novo.
            </p>
            <Button className="mt-4" variant="outline" onClick={() => q.refetch()}>
              <RefreshCw className="size-4" />
              Tentar novamente
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <div className="cax-empty">
            <span className="cax-empty-ico">
              <LayoutGrid className="size-7" />
            </span>
            <p className="text-lg font-semibold">Você ainda não tem ativos.</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Quando uma compra for entregue, o ativo aparece aqui automaticamente, organizado por
              categoria.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link
                  to="/loja"
                  search={{ categoria: "", q: "", ordem: "vendas", estoque: false, pagina: 1 }}
                >
                  Ir para a Loja
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/proxy" search={{ plano: "" }}>
                  Comprar proxy
                </Link>
              </Button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="cax-empty">
            <p className="font-semibold">
              {tab !== "all" && counts[tab].total === 0
                ? `Nenhum ativo ${CATEGORY_META[tab].label} ainda.`
                : "Nenhum ativo encontrado com esses filtros."}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {tab !== "all" && (
                <Button variant="outline" size="sm" onClick={() => setTab("all")}>
                  Ver todos
                </Button>
              )}
              {(term || activeFilters > 0) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setTerm("");
                    setStatus("all");
                    setPeriod("all");
                  }}
                >
                  Limpar busca e filtros
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-3">
            <div className="cax-grid cax-headrow" aria-hidden="true">
              <span>Ativo</span>
              <span>Tipo</span>
              <span>Status</span>
              <span>Informações</span>
              <span className="text-right">Ações</span>
            </div>
            <ul className="space-y-2">
              {filtered.map((r) => (
                <AssetLine key={r.key} r={r} onDetail={() => setDetail(r)} />
              ))}
            </ul>
          </div>
        )}
      </div>

      <AssetDetail r={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

function FilterGroup({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className="cax-chip"
          >
            {l}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Hero() {
  return (
    <section className="cax-hero">
      <div className="relative z-10 max-w-xl">
        <p className="cax-eyebrow">// Central de ativos</p>
        <h1 className="mt-3 text-3xl font-bold leading-[1.08] tracking-tight sm:text-4xl xl:text-[2.6rem]">
          Todos os seus ativos
          <br />
          em um só lugar.
        </h1>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base">
          Gerencie, acesse e acompanhe suas contas, BMs, proxies e demais produtos adquiridos na
          Franco Contingência.
        </p>
      </div>
      <div className="cax-art" aria-hidden="true">
        <div className="cax-glow" />
        <span className="cax-tile cax-t-meta">
          <MetaMark className="h-10 w-16 text-meta" />
          <small>Meta BMs</small>
        </span>
        <span className="cax-tile cax-t-google">
          <GoogleG className="size-12" />
        </span>
        <span className="cax-tile cax-t-tiktok">
          <TikTokMark className="size-10 text-foreground" />
        </span>
        <span className="cax-tile cax-t-sm cax-t-fb">
          <FacebookF className="size-7" />
        </span>
        <span className="cax-tile cax-t-sm cax-t-proxy">
          <AssetLogo category="proxy" className="size-7" />
        </span>
        <span className="cax-tag" style={{ left: "38%", top: "4%" }}>
          Google Ads
        </span>
        <span className="cax-tag" style={{ right: "2%", top: "16%" }}>
          TikTok Ads
        </span>
        <span className="cax-tag" style={{ left: "4%", bottom: "8%" }}>
          Perfis
        </span>
        <span className="cax-tag" style={{ left: "52%", bottom: "4%" }}>
          Proxies
        </span>
        <span className="cax-tag" style={{ right: "4%", bottom: "14%" }}>
          Outros
        </span>
      </div>
      <ul className="cax-benefits">
        <li>
          <Zap className="size-4" />
          Acesso rápido
        </li>
        <li>
          <Headphones className="size-4" />
          Renovação e suporte
        </li>
        <li>
          <Sparkles className="size-4" />
          Tudo organizado
        </li>
        <li>
          <ShieldCheck className="size-4" />
          Dados protegidos
        </li>
      </ul>
    </section>
  );
}

function AssetLine({ r, onDetail }: { r: AssetRow; onDetail: () => void }) {
  const [open, setOpen] = useState(false);
  const { isAdmin } = useAdminIdentity();
  const left = daysLeft(r.cycleEnd);
  const sub =
    r.category === "proxy"
      ? r.status === "active" && left != null
        ? left >= 0
          ? `Vence em ${left} ${left === 1 ? "dia" : "dias"}`
          : "Vencida"
        : `Desde ${fmtDate(r.acquiredAt)}`
      : r.expiredUnit && r.replacedAt
        ? `Trocada em ${fmtDate(r.replacedAt)}`
        : r.status === "delivered"
          ? `${r.replacesName ? "Enviada em" : "Em"} ${fmtDate(r.acquiredAt)}`
          : `Pedido em ${fmtDate(r.acquiredAt)}`;
  const info: string[] =
    r.category === "proxy"
      ? ([
          r.protocol && `Protocolo: ${r.protocol.toUpperCase()}`,
          r.location && `Localização: ${r.location}`,
        ].filter(Boolean) as string[])
      : r.giftReason
        ? [r.ref, `Brinde · Motivo: ${r.giftReason}`]
        : [
            r.ref,
            r.expiredUnit
              ? `${r.statusLabel.startsWith("Erro") ? "Com erro" : "Link expirado"} · trocada${r.replacedAt ? ` em ${fmtDate(r.replacedAt)}` : ""}`
              : r.replacesName
                ? `Substitui ${r.replacesName}`
                : r.hasData
                  ? "Dados disponíveis em “Ver dados”"
                  : "Dados liberados após a entrega",
          ];
  return (
    <li className="cax-row" data-cat={r.category}>
      <div className="cax-grid">
        <div className="flex min-w-0 items-center gap-3">
          <span className="cax-logo">
            <AssetLogo category={r.category} className="size-6" />
          </span>
          <div className="min-w-0">
            <p className="break-words font-semibold leading-snug">{r.name}</p>
            <button type="button" onClick={() => copy(r.ref, "ID copiado")} className="cax-id">
              ID: {r.ref}
              <Copy className="size-3" />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="cax-badge">{CATEGORY_META[r.category].badge}</span>
          {r.giftReason && <GiftTag />}
          {r.isTest && isAdmin && <span className="cax-badge cax-badge-test">Teste</span>}
        </div>
        <div>
          <p className="cax-status" data-s={r.status}>
            <i />
            {r.statusLabel}
          </p>
          <p className="text-xs text-muted-foreground">{sub}</p>
        </div>
        <div className="hidden min-w-0 items-start justify-between gap-2 text-sm text-muted-foreground lg:flex">
          <div className="min-w-0 space-y-0.5">
            {info.map((t) => (
              <p key={t} className="truncate">
                {t}
              </p>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label="Mais informações"
            className="cax-expand"
          >
            <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          {r.category === "proxy" ? (
            <>
              {r.testable && <ProxyTestDialog subscriptionId={r.subscriptionId!} label="Testar" />}
              {r.renewable ? (
                <ProxyRenewDialog
                  code={r.ref}
                  name={r.name}
                  cycleDays={r.cycleDays ?? 30}
                  cycleEnd={r.cycleEnd ?? null}
                />
              ) : null}
              <Button asChild size="sm">
                <Link to="/dashboard/proxy/$id" params={{ id: r.subscriptionId! }}>
                  Gerenciar
                </Link>
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                data-track="delivery:ver-dados"
                data-track-event="delivery_click"
                onClick={onDetail}
                disabled={!r.hasData}
              >
                <Eye className="size-4" />
                Ver dados
              </Button>
              {r.orderId && (
                <Button asChild size="sm" variant="outline">
                  <Link to="/dashboard/pedidos/$id" params={{ id: r.orderId }}>
                    Abrir pedido
                  </Link>
                </Button>
              )}
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="size-9" aria-label="Mais ações">
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onDetail}>Ver detalhes</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => copy(r.ref, "ID copiado")}>
                Copiar ID
              </DropdownMenuItem>
              {r.category === "proxy" && (
                <DropdownMenuItem asChild>
                  <Link to="/dashboard/proxy">Minhas proxies</Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <Link to="/dashboard/suporte">Suporte</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="mt-2 space-y-0.5 border-t border-border pt-2 text-sm text-muted-foreground lg:hidden">
        {info.map((t) => (
          <p key={t} className="break-words">
            {t}
          </p>
        ))}
      </div>
      {open && (
        <p className="mt-2 hidden border-t border-border pt-2 text-sm text-muted-foreground lg:block">
          Adquirido em {fmtDate(r.acquiredAt)} · {CATEGORY_META[r.category].label}
          {r.orderNumber ? ` · Pedido #${r.orderNumber}` : ""}
        </p>
      )}
    </li>
  );
}

function AssetDetail({ r, onClose }: { r: AssetRow | null; onClose: () => void }) {
  const reveal = useServerFn(revealMyAsset);
  const m = useMutation({
    mutationFn: (asset: AssetRow) =>
      reveal({ data: { deliveryId: asset.deliveryId ?? "", unitIndex: asset.unitIndex } }),
  });
  const fields = useMemo(() => {
    const v = m.data?.value;
    if (!v) return [];
    return v
      .split(/\r?\n|\s*\|\s*/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const i = l.indexOf(":");
        return i > 0 && i < 30
          ? { k: l.slice(0, i).trim(), v: l.slice(i + 1).trim() }
          : { k: "", v: l };
      });
  }, [m.data]);
  return (
    <Dialog
      open={!!r}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          m.reset();
        }
      }}
    >
      <DialogContent className="max-w-lg">
        {r && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3">
                <span className="cax-logo" data-cat={r.category}>
                  <AssetLogo category={r.category} className="size-6" />
                </span>
                <div className="min-w-0">
                  <DialogTitle className="break-words">{r.name}</DialogTitle>
                  <DialogDescription>
                    {CATEGORY_META[r.category].label} · {r.ref}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface p-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd className="font-medium">{r.statusLabel}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Aquisição</dt>
                <dd className="font-medium">{fmtDate(r.acquiredAt)}</dd>
              </div>
              {r.giftReason && (
                <div className="col-span-2">
                  <dt className="text-xs text-muted-foreground">Brinde · motivo</dt>
                  <dd className="font-medium">{r.giftReason}</dd>
                </div>
              )}
              {r.replacesName && (
                <div className="col-span-2">
                  <dt className="text-xs text-muted-foreground">Reposição de</dt>
                  <dd className="font-medium">{r.replacesName}</dd>
                </div>
              )}
              {r.expiredUnit && r.replacedAt && (
                <div>
                  <dt className="text-xs text-muted-foreground">Trocada em</dt>
                  <dd className="font-medium">{fmtDate(r.replacedAt)}</dd>
                </div>
              )}
              {r.orderNumber && (
                <div>
                  <dt className="text-xs text-muted-foreground">Pedido de origem</dt>
                  <dd className="font-medium">#{r.orderNumber}</dd>
                </div>
              )}
              {r.location && (
                <div>
                  <dt className="text-xs text-muted-foreground">Localização</dt>
                  <dd className="font-medium">{r.location}</dd>
                </div>
              )}
              {r.protocol && (
                <div>
                  <dt className="text-xs text-muted-foreground">Protocolo</dt>
                  <dd className="font-medium">{r.protocol.toUpperCase()}</dd>
                </div>
              )}
              {r.cycleEnd && (
                <div>
                  <dt className="text-xs text-muted-foreground">Vencimento</dt>
                  <dd className="font-medium">{fmtDate(r.cycleEnd)}</dd>
                </div>
              )}
            </dl>
            {r.category === "proxy" ? (
              <Button asChild>
                <Link to="/dashboard/proxy/$id" params={{ id: r.subscriptionId! }}>
                  Abrir em Minhas proxies
                </Link>
              </Button>
            ) : r.hasData && r.deliveryId ? (
              m.data?.allowed ? (
                <div className="space-y-2">
                  {fields.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nenhum dado registrado nesta entrega.
                    </p>
                  ) : (
                    fields.map((f, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          {f.k && <p className="text-xs text-muted-foreground">{f.k}</p>}
                          <p className="break-all font-mono text-sm">{f.v}</p>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 shrink-0"
                          aria-label={`Copiar ${f.k || "valor"}`}
                          onClick={() => copy(f.v)}
                        >
                          <Copy className="size-4" />
                        </Button>
                      </div>
                    ))
                  )}
                  {m.data.value && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => copy(m.data!.value!, "Dados copiados")}
                    >
                      <Copy className="size-4" />
                      Copiar tudo
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  {m.data && !m.data.allowed && (
                    <p className="text-sm text-destructive">
                      Este ativo não está disponível para a sua conta.
                    </p>
                  )}
                  {m.isError && (
                    <p className="text-sm text-destructive">
                      Não foi possível abrir os dados. Tente de novo.
                    </p>
                  )}
                  <Button
                    data-track="delivery:abrir-dados"
                    data-track-event="delivery_click"
                    onClick={() => m.mutate(r)}
                    disabled={m.isPending}
                  >
                    <Eye className="size-4" />
                    {m.isPending ? "Abrindo..." : "Ver dados do ativo"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Os dados só aparecem depois deste clique. Não compartilhe com ninguém.
                  </p>
                </>
              )
            ) : (
              <p className="text-sm text-muted-foreground">
                {r.expiredUnit
                  ? r.statusLabel.startsWith("Erro")
                    ? "erro / resolvido com troca"
                    : "link expirado / resolvido"
                  : "Os dados ficam disponíveis assim que a entrega for concluída."}
              </p>
            )}
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/suporte">Precisa de ajuda? Falar com o suporte</Link>
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const STAGE_TONE: Record<ReplacementStage, string> = {
  pending: "border-warning/50 bg-warning/10 text-warning",
  in_progress: "border-primary/50 bg-primary/10 text-primary",
  done: "border-success/50 bg-success/10 text-success",
};

/** Status de cada reposição (pendente, em andamento, concluída) com data e horário. Só leitura. */
function ReplacementPanel() {
  const list = useServerFn(listMyReplacements);
  const q = useQuery({ queryKey: ["my-replacements"], queryFn: () => list() });
  const rows: ReplacementEntry[] = q.data ?? [];
  const count = (s: ReplacementStage) => rows.filter((r) => r.stage === s).length;
  return (
    <section className="cax-panel p-4" aria-labelledby="reposicoes-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="reposicoes-title" className="text-lg font-semibold">
            Suas reposições
          </h2>
          <p className="text-sm text-muted-foreground">
            Acompanhe cada troca de BM, do pedido no atendimento até a entrega.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["pending", "in_progress", "done"] as ReplacementStage[]).map((s) => (
            <span
              key={s}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${STAGE_TONE[s]}`}
            >
              {REPLACEMENT_STAGE_LABEL[s]}{" "}
              <span className="tabular-nums">{q.isPending ? "…" : count(s)}</span>
            </span>
          ))}
        </div>
      </div>
      {q.isPending ? (
        <Skeleton className="mt-4 h-16 rounded-xl" />
      ) : q.isError ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted-foreground">Não foi possível carregar suas reposições.</span>
          <Button size="sm" variant="outline" onClick={() => q.refetch()}>
            <RefreshCw className="size-4" />
            Tentar novamente
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Nenhuma reposição até agora. Se uma BM der problema, abra um chamado no suporte e a troca
          aparece aqui.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {rows.map((r) => (
            <li
              key={r.key}
              className="flex flex-col gap-2 rounded-xl border border-border bg-background/40 p-3 sm:flex-row sm:items-center"
            >
              <span
                className={`inline-flex w-fit shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${STAGE_TONE[r.stage]}`}
              >
                {REPLACEMENT_STAGE_LABEL[r.stage]}
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-semibold">{r.title}</p>
                <p className="break-words text-xs text-muted-foreground">{r.detail}</p>
              </div>
              <time
                dateTime={r.at}
                className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground"
              >
                {stageDateTime(r.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
