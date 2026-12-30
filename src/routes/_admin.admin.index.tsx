import { createFileRoute, Link } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Boxes,
  Headphones,
  Package,
  Plus,
  Settings,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getAdminOverview } from "@/lib/admin.functions";
import { getAdminDashboard } from "@/lib/admin-command.functions";
import { getDashboardFinance } from "@/lib/admin-finance.functions";
import { StatCard, financeGroups } from "@/components/finance-stats";
import { ArrowRight, Lock } from "lucide-react";

export const Route = createFileRoute("/_admin/admin/")({
  head: () => ({
    meta: [
      { title: "Painel | Admin Franco" },
      { name: "description", content: "Visão operacional protegida da Franco Contingência." },
      { property: "og:title", content: "Painel | Admin Franco" },
      { property: "og:description", content: "Visão operacional protegida." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminHome,
});

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const RANGES = [7, 30, 90] as const;
const TONES = ["green", "blue", "violet", "cyan", "gold", "pink"] as const;

function AdminHome() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const fetchOverview = useServerFn(getAdminOverview);
  const fetchDashboard = useServerFn(getAdminDashboard);
  const overview = useQuery({ queryKey: ["admin-overview"], queryFn: () => fetchOverview() });
  const dashboard = useQuery({
    queryKey: ["admin-dashboard", days],
    queryFn: () => fetchDashboard({ data: { days } }),
  });
  const fetchFinance = useServerFn(getDashboardFinance);
  const finance = useQuery({
    queryKey: ["admin-dashboard-finance", days],
    queryFn: () => fetchFinance({ data: { days } }),
  });

  const counts = overview.data?.counts;
  const totals = dashboard.data?.totals;
  const previous = dashboard.data?.previous;

  const periodCards = [
    {
      label: "Receita paga",
      value: brl(totals?.revenueCents ?? 0),
      current: totals?.revenueCents ?? 0,
      prev: previous?.revenueCents ?? 0,
      icon: Banknote,
    },
    {
      label: "Pedidos",
      value: String(totals?.orders ?? 0),
      current: totals?.orders ?? 0,
      prev: previous?.orders ?? 0,
      icon: Package,
    },
    {
      label: "Pedidos pagos",
      value: String(totals?.paidOrders ?? 0),
      current: totals?.paidOrders ?? 0,
      prev: previous?.paidOrders ?? 0,
      icon: Wallet,
    },
    {
      label: "Novos clientes",
      value: String(totals?.customers ?? 0),
      current: totals?.customers ?? 0,
      prev: previous?.customers ?? 0,
      icon: Users,
    },
    {
      label: "Chamados abertos no período",
      value: String(totals?.tickets ?? 0),
      current: totals?.tickets ?? 0,
      prev: previous?.tickets ?? 0,
      icon: Headphones,
    },
  ];

  const baseCards: Array<{ label: string; value: number; icon: LucideIcon }> = [
    { label: "Produtos no catálogo", value: counts?.products ?? 0, icon: ShoppingBag },
    { label: "Unidades em estoque", value: counts?.inventory ?? 0, icon: Boxes },
    { label: "Clientes cadastrados", value: counts?.customers ?? 0, icon: Users },
    { label: "Pedidos totais", value: counts?.orders ?? 0, icon: Package },
  ];

  const series = (dashboard.data?.series ?? []).map((point) => ({
    date: new Date(`${point.date}T12:00:00Z`).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
    }),
    pedidos: point.orders,
    receita: point.revenueCents / 100,
  }));

  return (
    <>
      <header className="dsx-hero">
        <div className="relative z-10">
          <p className="dsx-kicker">// Administração</p>
          <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
            Central de gestão <span className="dsx-grad">Franco</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Dados reais da operação. O que ainda não existe aparece como zero ou “Não configurado”,
            nunca como estimativa.
          </p>
        </div>
        <div className="relative z-10 flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link to="/admin/produtos">
              <Plus className="mr-2 size-4" />
              Novo produto
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/admin/financeiro" search={{ tab: "carteira" }}>
              <Wallet className="mr-2 size-4" />
              Ajustar saldo
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/admin/configuracoes" search={{ tab: "conteudo" }}>
              <Settings className="mr-2 size-4" />
              Conteúdo do site
            </Link>
          </Button>
        </div>
      </header>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Período:</span>
        {RANGES.map((range) => (
          <Button
            key={range}
            size="sm"
            variant={range === days ? "default" : "outline"}
            onClick={() => setDays(range)}
          >
            {range} dias
          </Button>
        ))}
        <span className="text-xs text-muted-foreground">comparado aos {days} dias anteriores</span>
        <span
          className="w-full text-xs text-muted-foreground"
          title="Origem: pedidos, cadastros e chamados do site. Fora: ambiente de teste, contas da equipe, contas QA ou com “teste” no nome, e produtos de teste ([TESTE], TST, teste, sandbox)."
        >
          Só dados reais: sem contas da equipe ou de teste, sem produtos de teste e sem PIX de
          teste. A receita conta só pagamentos confirmados.
        </span>
      </div>

      {dashboard.isLoading ? (
        <Skeleton className="mt-6 h-40 w-full" />
      ) : dashboard.isError ? (
        <div className="mt-6">
          <QueryErrorState
            error={dashboard.error}
            onRetry={() => void dashboard.refetch()}
            retrying={dashboard.isFetching}
            what="os indicadores do período"
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {periodCards.map(({ label, value, current, prev, icon: Icon }) => {
            const delta =
              prev === 0 ? (current === 0 ? 0 : 100) : Math.round(((current - prev) / prev) * 100);
            const up = delta >= 0;
            return (
              <article
                key={label}
                className="dsx-stat !block"
                data-tone={TONES[periodCards.findIndex((c) => c.label === label) % TONES.length]}
              >
                <div className="flex items-center justify-between">
                  <span className="dsx-ico">
                    <Icon className="size-4" />
                  </span>
                  <span
                    className={`flex items-center gap-1 text-xs font-medium ${up ? "text-success" : "text-destructive"}`}
                  >
                    {up ? (
                      <ArrowUpRight className="size-3" />
                    ) : (
                      <ArrowDownRight className="size-3" />
                    )}
                    {Math.abs(delta)}%
                  </span>
                </div>
                <p className="mt-5 text-2xl font-semibold tabular-nums">{value}</p>
                <p className="mt-1 text-sm text-muted-foreground">{label}</p>
              </article>
            );
          })}
        </div>
      )}

      <section className="mt-8 dsx-panel">
        <h2 className="font-display text-xl font-semibold">Evolução da operação</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pedidos e receita paga por dia nos últimos {days} dias.
        </p>
        <div className="mt-6 h-64 w-full">
          {dashboard.isLoading ? (
            <Skeleton className="h-full w-full" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="var(--muted-foreground)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="var(--muted-foreground)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    color: "var(--foreground)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="pedidos"
                  stroke="var(--brand-light)"
                  fill="var(--brand-light)"
                  fillOpacity={0.15}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="receita"
                  stroke="var(--brand)"
                  fill="var(--brand)"
                  fillOpacity={0.1}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <section className="mt-8 dsx-panel" aria-label="Financeiro e fidelidade">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold">Financeiro e fidelidade</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Mesmos cálculos da página Financeiro. Receita, saldo, pontos e benefícios são
              indicadores separados.
            </p>
          </div>
        </div>
        {finance.isLoading ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 w-full rounded-2xl" />
            ))}
          </div>
        ) : finance.isError ? (
          <div className="mt-5">
            <QueryErrorState
              error={finance.error}
              onRetry={() => void finance.refetch()}
              retrying={finance.isFetching}
              what="os dados financeiros"
            />
          </div>
        ) : finance.data && !finance.data.allowed ? (
          <p className="mt-5 flex items-center gap-2 rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            <Lock className="size-4 shrink-0" />
            Seu perfil não tem acesso aos dados financeiros.
          </p>
        ) : finance.data && finance.data.allowed ? (
          <div className="mt-5 space-y-6">
            {financeGroups(finance.data).map((group) => (
              <div key={group.id}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <h3 className="font-semibold">{group.title}</h3>
                    <p className="text-xs text-muted-foreground">{group.scope}</p>
                  </div>
                  <Link
                    to="/admin/financeiro"
                    search={{ tab: group.tab }}
                    className="fin-link flex items-center gap-1 text-sm font-medium text-primary"
                  >
                    Abrir
                    <ArrowRight className="size-3.5" />
                  </Link>
                </div>
                {group.id === "revenue" &&
                  finance.data.allowed &&
                  finance.data.paidOrders === 0 && (
                    <p className="mb-3 text-sm text-muted-foreground">
                      Nenhuma receita confirmada neste período.
                    </p>
                  )}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
                  {group.items.map((item) => (
                    <StatCard key={item.label} item={item} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <section className="dsx-panel">
          <h2 className="font-display text-xl font-semibold">Alertas operacionais</h2>
          <div className="mt-5 divide-y divide-border">
            {(dashboard.data?.alerts ?? []).map((alert) => (
              <Link
                key={alert.id}
                to={alert.to}
                {...(alert.tab ? { search: { tab: alert.tab } } : {})}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3 hover:text-brand-light"
              >
                <p className="truncate text-sm">{alert.label}</p>
                <Badge
                  variant={
                    alert.count > 0 && alert.tone === "warning" ? "destructive" : "secondary"
                  }
                >
                  {alert.count}
                </Badge>
              </Link>
            ))}
            {dashboard.isLoading && <Skeleton className="h-24 w-full" />}
          </div>
        </section>

        <section className="dsx-panel">
          <h2 className="font-display text-xl font-semibold">Base cadastrada</h2>
          <div className="mt-5 grid grid-cols-2 gap-4">
            {baseCards.map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className="dsx-short !block"
                data-tone={TONES[baseCards.findIndex((c) => c.label === label) % TONES.length]}
              >
                <span className="dsx-ico">
                  <Icon className="size-4" />
                </span>
                <p className="mt-3 text-xl font-semibold tabular-nums">{value}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <StatusList
          title="APIs"
          items={(overview.data?.integrations ?? []).map((item) => ({
            name: item.name,
            ready: item.configured && item.enabled,
            detail: item.mode,
          }))}
        />
        <StatusList
          title="Pagamentos"
          items={(overview.data?.paymentMethods ?? []).map((item) => ({
            name: item.displayName,
            ready: item.configured && item.enabled,
            detail: item.mode,
          }))}
        />
      </div>
    </>
  );
}

function StatusList({
  title,
  items,
}: {
  title: string;
  items: Array<{ name: string; ready: boolean; detail: string }>;
}) {
  return (
    <section className="dsx-panel">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      <div className="mt-5 divide-y divide-border">
        {items.length === 0 && (
          <p className="py-3 text-sm text-muted-foreground">Nenhum registro.</p>
        )}
        {items.map((item) => (
          <div
            key={item.name}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3"
          >
            <div className="min-w-0">
              <p className="truncate font-medium">{item.name}</p>
              <p className="text-xs text-muted-foreground">{item.detail}</p>
            </div>
            <Badge variant={item.ready ? "default" : "secondary"}>
              {item.ready ? "Ativo" : "Não configurado"}
            </Badge>
          </div>
        ))}
      </div>
    </section>
  );
}
