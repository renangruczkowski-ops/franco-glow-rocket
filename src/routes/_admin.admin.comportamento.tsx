import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/query-state";
import { getSessionTimeline, getVisitorBehavior } from "@/lib/behavior.functions";

export const Route = createFileRoute("/_admin/admin/comportamento")({
  head: () => ({
    meta: [
      { title: "Comportamento dos visitantes | Admin Franco" },
      { name: "description", content: "Consulta de navegação e sessões no Admin Franco." },
      { property: "og:title", content: "Comportamento dos visitantes | Admin Franco" },
      { property: "og:description", content: "Consulta de navegação e sessões no Admin Franco." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BehaviorPage,
});

const PERIODS = [
  { v: 1, l: "Hoje" },
  { v: 7, l: "Últimos 7 dias" },
  { v: 30, l: "Últimos 30 dias" },
] as const;
const EVENTS = [
  "page_view",
  "nav_click",
  "product_click",
  "category_click",
  "product_view",
  "search",
  "add_to_cart",
  "add_to_cart_click",
  "remove_from_cart",
  "checkout_start",
  "order_created",
  "login",
  "signup",
  "delivery_click",
  "support_click",
  "whatsapp_click",
  "banner_click",
  "partner_click",
];
const fmt = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const sel = "h-9 rounded-md border border-border bg-background px-2 text-sm";

function List({ title, rows }: { title: string; rows: Array<{ label: string; count: number }> }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface p-5">
      <h3 className="font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Sem dados no período.</p>
      ) : (
        <ol className="mt-3 space-y-1.5 text-sm">
          {rows.map((r) => (
            <li key={r.label} className="flex justify-between gap-3">
              <span className="min-w-0 truncate" title={r.label}>
                {r.label}
              </span>
              <span className="font-semibold tabular-nums">{r.count}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function BehaviorPage() {
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [page, setPage] = useState("");
  const [event, setEvent] = useState("");
  const [product, setProduct] = useState("");
  const [device, setDevice] = useState("");
  const [visitor, setVisitor] = useState<"all" | "anon" | "auth">("all");
  const [session, setSession] = useState<string | null>(null);
  const fn = useServerFn(getVisitorBehavior);
  const tl = useServerFn(getSessionTimeline);
  const f = {
    days,
    page: page.trim() || undefined,
    event: event || undefined,
    product: product.trim() || undefined,
    device: (device || undefined) as "mobile" | undefined,
    visitor,
  };
  const q = useQuery({ queryKey: ["behavior", f], queryFn: () => fn({ data: f }) });
  const t = useQuery({
    queryKey: ["behavior-session", session],
    queryFn: () => {
      if (!session) throw new Error("Sessão não selecionada.");
      return tl({ data: { sessionId: session } });
    },
    enabled: !!session,
  });
  const d = q.data;
  return (
    <div className="min-w-0 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">Comportamento dos visitantes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cliques e navegação registrados. "Compra confirmada" só conta pedidos com pagamento
          confirmado pelo servidor.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <Button
            key={p.v}
            size="sm"
            variant={days === p.v ? "default" : "outline"}
            onClick={() => setDays(p.v)}
          >
            {p.l}
          </Button>
        ))}
        <Input
          className="h-9 w-44"
          placeholder="Página (ex.: /loja)"
          value={page}
          onChange={(e) => setPage(e.target.value)}
        />
        <select
          className={sel}
          value={event}
          onChange={(e) => setEvent(e.target.value)}
          aria-label="Evento"
        >
          <option value="">Todos os eventos</option>
          {EVENTS.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <Input
          className="h-9 w-32"
          placeholder="ID do produto"
          value={product}
          onChange={(e) => setProduct(e.target.value)}
        />
        <select
          className={sel}
          value={device}
          onChange={(e) => setDevice(e.target.value)}
          aria-label="Dispositivo"
        >
          <option value="">Todos os aparelhos</option>
          <option value="mobile">Celular</option>
          <option value="tablet">Tablet</option>
          <option value="desktop">Computador</option>
        </select>
        <select
          className={sel}
          value={visitor}
          onChange={(e) => setVisitor(e.target.value as "all")}
          aria-label="Visitante"
        >
          <option value="all">Todos</option>
          <option value="anon">Anônimos</option>
          <option value="auth">Autenticados</option>
        </select>
      </div>
      {q.isError ? (
        <QueryErrorState
          error={q.error}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
          what="o comportamento dos visitantes"
        />
      ) : !d ? (
        <Skeleton className="h-96" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ["Sessões", d.totals.sessions],
              ["Visualizações", d.totals.pageViews],
              ["Cliques", d.totals.clicks],
              ["Sessões no painel do cliente", d.totals.panelSessions],
              ["Compras confirmadas", d.totals.confirmedPurchases],
            ].map(([l, v]) => (
              <div key={l as string} className="rounded-lg border border-border bg-surface p-4">
                <p className="text-xs text-muted-foreground">{l}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p>
              </div>
            ))}
          </div>
          {d.totals.truncated && (
            <p className="text-xs text-muted-foreground">
              Mostrando os 20.000 eventos mais recentes do período.
            </p>
          )}
          <div className="min-w-0 rounded-lg border border-border bg-surface p-5">
            <h3 className="font-semibold">Funil por sessão</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-4 text-sm">
              {[
                ["Viu produto", d.funnel.product],
                ["Adicionou ao carrinho", d.funnel.cart],
                ["Iniciou checkout", d.funnel.checkout],
                ["Compra confirmada", d.funnel.paid],
              ].map(([l, v]) => (
                <div key={l as string} className="rounded-md border border-border p-3">
                  <p className="text-muted-foreground">{l}</p>
                  <p className="text-xl font-semibold">{v}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <List title="Páginas mais acessadas" rows={d.topPages} />
            <List title="Botões e links mais clicados" rows={d.topButtons} />
            <List
              title="Produtos mais clicados"
              rows={d.topProducts.map((p) => ({ label: `${p.label} (#${p.id})`, count: p.count }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="min-w-0 rounded-lg border border-border bg-surface p-5">
              <h3 className="font-semibold">Eventos recentes</h3>
              <div className="mt-3 max-h-[480px] overflow-auto text-sm">
                <table className="w-full">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1">Horário</th>
                      <th>Ação</th>
                      <th>Página</th>
                      <th>Elemento</th>
                      <th>Sessão</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.events.map((e, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="py-1.5 pr-2 whitespace-nowrap">{fmt(e.at)}</td>
                        <td className="pr-2">{e.event}</td>
                        <td className="pr-2 whitespace-nowrap">{e.page ?? "—"}</td>
                        <td className="pr-2 truncate max-w-40">{e.element ?? e.entity ?? "—"}</td>
                        <td>
                          {e.session ? (
                            <button
                              type="button"
                              className="text-brand-light underline"
                              onClick={() => setSession(e.session)}
                            >
                              {e.session.slice(0, 8)}
                              {e.authenticated ? " · conta" : ""}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {d.events.length === 0 && (
                  <p className="py-4 text-muted-foreground">Nenhum evento no período.</p>
                )}
              </div>
            </div>
            <div className="min-w-0 rounded-lg border border-border bg-surface p-5">
              <h3 className="font-semibold">Histórico da sessão</h3>
              {!session ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Clique numa sessão na lista para ver as ações em ordem.
                </p>
              ) : t.isError ? (
                <QueryErrorState
                  error={t.error}
                  onRetry={() => void t.refetch()}
                  retrying={t.isFetching}
                  what="o histórico da sessão"
                />
              ) : !t.data ? (
                <Skeleton className="mt-3 h-40" />
              ) : (
                <ol className="mt-3 max-h-[440px] space-y-2 overflow-auto break-words text-sm">
                  {t.data.map((e, i) => (
                    <li key={i} className="border-l-2 border-primary/40 pl-3">
                      <p className="text-xs text-muted-foreground">
                        {fmt(e.at)} · {e.device ?? "—"}
                        {e.authenticated ? " · conta" : " · anônimo"}
                      </p>
                      <p>
                        {e.event} — {e.page ?? "—"}
                        {e.element ? ` · ${e.element}` : ""}
                        {e.entity ? ` · ${e.entity}` : ""}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
