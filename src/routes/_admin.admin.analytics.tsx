import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, Download, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getAnalyticsOverview, exportAnalyticsCsv } from "@/lib/analytics.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/admin/analytics")({
  head: () => ({
    meta: [{ title: "Franco Analytics | Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminAnalyticsPage,
});

const PERIODS = [7, 30, 90] as const;

const CARDS: Array<{
  key: keyof import("@/lib/analytics.functions").AnalyticsOverview["totals"];
  label: string;
}> = [
  { key: "sessions", label: "Sessões" },
  { key: "pageViews", label: "Páginas vistas" },
  { key: "productViews", label: "Produtos vistos" },
  { key: "addToCart", label: "Adições ao carrinho" },
  { key: "checkoutStarts", label: "Checkouts iniciados" },
  { key: "purchases", label: "Compras pagas" },
  { key: "searches", label: "Buscas" },
  { key: "whatsappClicks", label: "Cliques no WhatsApp" },
  { key: "signups", label: "Cadastros" },
  { key: "logins", label: "Logins" },
];

function Delta({ current, previous }: { current: number; previous: number }) {
  if (previous === 0)
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <Minus className="size-3" />
        sem base anterior
      </span>
    );
  const pct = Math.round(((current - previous) / previous) * 100);
  const up = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium ${up ? "text-success" : "text-destructive"}`}
    >
      {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
      {Math.abs(pct)}% vs período anterior
    </span>
  );
}

function DataTable({
  title,
  rows,
  mapLabel,
}: {
  title: string;
  rows: Array<{ label: string; count: number }>;
  mapLabel?: (label: string) => string;
}) {
  return (
    <section className="rounded-lg border border-border bg-surface p-5">
      <h3 className="font-display text-base font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Sem dados no período — a coleta começou agora e será preenchida com o uso real.
        </p>
      ) : (
        <table className="mt-4 w-full text-sm">
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-border last:border-0">
                <td className="max-w-0 truncate py-2 pr-4">
                  {mapLabel ? mapLabel(row.label) : row.label}
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">{row.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function AdminAnalyticsPage() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const overviewFn = useServerFn(getAnalyticsOverview);
  const exportFn = useServerFn(exportAnalyticsCsv);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-analytics", days],
    queryFn: () => overviewFn({ data: { days } }),
  });

  async function exportCsv() {
    try {
      const result = await exportFn({ data: { days } });
      const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success(`${result.count} eventos exportados.`);
    } catch {
      toast.error("Não foi possível exportar os eventos.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Franco Analytics</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Métricas reais coletadas do site. Períodos anteriores à implantação aparecem zerados.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-border bg-surface p-1">
            {PERIODS.map((value) => (
              <Button
                key={value}
                size="sm"
                variant={days === value ? "default" : "ghost"}
                onClick={() => setDays(value)}
              >
                {value}d
              </Button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={() => void exportCsv()}>
            <Download className="size-4" />
            CSV
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, index) => (
            <Skeleton key={index} className="h-24" />
          ))}
        </div>
      ) : isError || !data ? (
        <div className="rounded-lg border border-border bg-surface p-10 text-center">
          <p className="font-medium">Não foi possível carregar o Analytics.</p>
          <Button className="mt-4" variant="outline" onClick={() => void refetch()}>
            Tentar novamente
          </Button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {CARDS.map((card) => (
              <div key={card.key} className="rounded-lg border border-border bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {card.label}
                </p>
                <p className="mt-2 font-display text-2xl font-semibold tabular-nums">
                  {data.totals[card.key].toLocaleString("pt-BR")}
                </p>
                <div className="mt-1">
                  <Delta
                    current={data.totals[card.key]}
                    previous={Number(data.previous[card.key] ?? 0)}
                  />
                </div>
              </div>
            ))}
          </div>

          <section className="rounded-lg border border-border bg-surface p-5">
            <h3 className="font-display text-base font-semibold">Visitas por dia</h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.series}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(value: string) => value.slice(5).split("-").reverse().join("/")}
                    tick={{ fontSize: 12 }}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} width={36} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="pageViews"
                    name="Páginas vistas"
                    stroke="hsl(var(--primary))"
                    fill="hsl(var(--primary) / 0.2)"
                  />
                  <Area
                    type="monotone"
                    dataKey="sessions"
                    name="Sessões"
                    stroke="hsl(var(--success, 142 70% 45%))"
                    fill="transparent"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-lg border border-border bg-surface p-5">
            <h3 className="font-display text-base font-semibold">Funil de conversão</h3>
            <div className="mt-4 flex flex-wrap items-stretch gap-2">
              {data.funnel.map((step, index) => {
                const base = data.funnel[0]?.count || 0;
                const width = base > 0 ? Math.max(12, Math.round((step.count / base) * 100)) : 12;
                return (
                  <div key={step.step} className="min-w-[140px] flex-1">
                    <div
                      className="rounded-md bg-primary/15 px-3 py-2 text-center"
                      style={{ width: `${width}%`, minWidth: "100%" }}
                    >
                      <p className="text-xs text-muted-foreground">{step.step}</p>
                      <p className="font-display text-lg font-semibold tabular-nums">
                        {step.count}
                      </p>
                    </div>
                    {index > 0 && data.funnel[index - 1]!.count > 0 && (
                      <p className="mt-1 text-center text-xs text-muted-foreground">
                        {Math.round((step.count / data.funnel[index - 1]!.count) * 100)}% da etapa
                        anterior
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <DataTable title="Páginas mais vistas" rows={data.topPages} />
            <DataTable title="Produtos mais vistos" rows={data.topProducts} />
            <DataTable title="Termos mais buscados" rows={data.topSearches} />
            <DataTable title="Origens (UTM)" rows={data.topSources} />
            <DataTable title="Sites que trouxeram visitantes" rows={data.topReferrers} />
          </div>
        </>
      )}
    </div>
  );
}
