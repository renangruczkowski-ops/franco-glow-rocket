import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Plus, RefreshCw, Search, ArrowUpRight } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyProxySubscriptions } from "@/lib/proxy.functions";
import { PRODUCT_KIND_LABEL, PROXY_STATUS_LABEL, asKind, proxyCode } from "@/lib/proxy-pricing";
import { brl, statusTone } from "@/lib/proxy";
import { ProxyTestDialog } from "@/components/proxy-test-dialog";
import { ProxyRenewDialog } from "@/components/proxy-renew-dialog";

function daysLeft(end: string | null) {
  if (!end) return null;
  const d = Math.ceil((new Date(end).getTime() - Date.now()) / 86_400_000);
  return d < 0
    ? "Vencida"
    : d === 0
      ? "Vence hoje"
      : `${d} ${d === 1 ? "dia restante" : "dias restantes"}`;
}

export const Route = createFileRoute("/_dashboard/dashboard/proxy/")({
  head: () => ({
    meta: [
      { title: "Minhas proxies | Franco Contingência" },
      { name: "description", content: "Pedidos de proxy da sua conta Franco." },
      { property: "og:title", content: "Minhas proxies | Franco Contingência" },
      {
        property: "og:description",
        content: "Acompanhe o estado dos seus pedidos de teste de proxy.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProxyList,
});

const FILTERS = [
  ["all", "Todas"],
  ["active", "Ativa"],
  ["partial", "Parcial"],
  ["renewal_window", "Renovação"],
  ["awaiting_payment", "Aguardando pagamento"],
  ["provisioning", "Provisionando"],
  ["expired", "Expirada"],
  ["cancelled", "Cancelada"],
] as const;
const PAGE = 20;
const FAMILY_EMOJI = { datacenter: "🖥️", residential: "🏠", isp: "📡", mobile: "📱" } as const;

function ProxyList() {
  const fetchList = useServerFn(listMyProxySubscriptions);
  const q = useQuery({ queryKey: ["my-proxy-subscriptions"], queryFn: () => fetchList() });
  const [filter, setFilter] = useState("all");
  const [family, setFamily] = useState("all");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const rows = useMemo(() => q.data ?? [], [q.data]);
  const counts = useMemo(
    () =>
      rows.reduce<Record<string, number>>(
        (acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }),
        {},
      ),
    [rows],
  );
  const families = [
    ...new Set(
      rows.map((r) => asKind((r.plan_snapshot as { product_kind?: string })?.product_kind)),
    ),
  ];
  const list = rows
    .filter(
      (r) =>
        (filter === "all" || r.status === filter) &&
        (family === "all" ||
          asKind((r.plan_snapshot as { product_kind?: string })?.product_kind) === family) &&
        (!term.trim() ||
          `${proxyCode(r.number)} ${r.customer_note} ${(r.plan_snapshot as { public_name?: string })?.public_name ?? ""}`
            .toLowerCase()
            .includes(term.trim().toLowerCase())),
    )
    .sort((a, b) => (a.cycle_end ?? "9999").localeCompare(b.cycle_end ?? "9999"));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const visible = list.slice((Math.min(page, pages) - 1) * PAGE, Math.min(page, pages) * PAGE);

  return (
    <div>
      <DashboardPageHeader
        title="Minhas proxies"
        description="Central das suas proxies: acesso, teste de conexão, vencimento e renovação."
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/dashboard/proxy/recomendar">Qual proxy escolher?</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/dashboard/proxy/diagnostico">Diagnóstico de erro</Link>
            </Button>
            <Button asChild>
              <Link to="/proxy" search={{ plano: "" }}>
                <Plus /> Ver planos
              </Link>
            </Button>
          </div>
        }
      />
      <div className="proxy-intro mb-6 overflow-hidden rounded-md px-5 py-6 sm:px-8">
        <p className="text-xs font-bold uppercase text-brand-light">Franco / Proxy</p>
        <p className="mt-2 font-display text-xl font-bold sm:text-2xl">
          Seus pedidos, em um só lugar.
        </p>
        <p className="mt-2 text-sm">
          Acompanhe o estado, o período contratado e os dados de acesso de cada pedido. A renovação
          automática ainda não está disponível.
        </p>
      </div>
      {!q.isPending && !q.isError && (
        <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Pedidos", rows.length],
            ["Aguardando pagamento", counts["awaiting_payment"] ?? 0],
            ["Ativas", counts["active"] ?? 0],
            ["Encerradas", (counts["cancelled"] ?? 0) + (counts["expired"] ?? 0)],
          ].map(([label, count], i) => (
            <div
              key={label}
              className={`proxy-kind-${(["datacenter", "isp", "residential", "mobile"] as const)[i]} border-t-[3px] border-[var(--proxy-family)] bg-surface px-4 py-3`}
            >
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 font-display text-2xl font-semibold">{count}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Buscar assinaturas"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por código, plano ou observação"
            className="pl-9"
          />
        </div>
        <Button variant="outline" onClick={() => void q.refetch()} disabled={q.isFetching}>
          <RefreshCw className={q.isFetching ? "animate-spin" : ""} /> Atualizar
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {FILTERS.map(([k, l]) => (
          <Button
            key={k}
            size="sm"
            variant={filter === k ? "default" : "outline"}
            onClick={() => {
              setFilter(k);
              setPage(1);
            }}
          >
            {l}
          </Button>
        ))}
      </div>
      {families.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Tipo:</span>
          <Button
            size="sm"
            variant={family === "all" ? "default" : "outline"}
            onClick={() => {
              setFamily("all");
              setPage(1);
            }}
          >
            Todos
          </Button>
          {families.map((k) => (
            <Button
              key={k}
              size="sm"
              variant={family === k ? "default" : "outline"}
              onClick={() => {
                setFamily(k);
                setPage(1);
              }}
            >
              {PRODUCT_KIND_LABEL[k]}
            </Button>
          ))}
        </div>
      )}
      <div className="mt-6">
        {q.isPending ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        ) : q.isError ? (
          <div className="rounded-lg border border-border bg-surface p-6 text-center">
            <p className="font-semibold">Não foi possível carregar suas assinaturas.</p>
            <Button className="mt-3" variant="outline" onClick={() => void q.refetch()}>
              Tentar de novo
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-surface p-8 text-center text-sm text-muted-foreground">
            {rows.length === 0 ? (
              <>
                <p className="font-semibold text-foreground">Você ainda não tem proxies.</p>
                <p className="mt-1">
                  Contrate IPv6, IPv4, ISP ou Residencial e gerencie tudo por aqui.
                </p>
                <Button asChild className="mt-4">
                  <Link to="/proxy" search={{ plano: "" }}>
                    <Plus /> Comprar proxy
                  </Link>
                </Button>
              </>
            ) : (
              "Nenhum pedido com esses filtros."
            )}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {visible.map((r) => (
              <div
                key={r.id}
                className={`proxy-account-row proxy-kind-${asKind((r.plan_snapshot as { product_kind?: string })?.product_kind)} rounded-md border border-border bg-surface p-5`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-muted-foreground">
                    {proxyCode(r.number)}
                  </span>
                  <Badge variant="outline" className={statusTone(r.status)}>
                    {PROXY_STATUS_LABEL[r.status] ?? r.status}
                  </Badge>
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <span className="proxy-kind-symbol" aria-hidden="true">
                    {
                      FAMILY_EMOJI[
                        asKind((r.plan_snapshot as { product_kind?: string })?.product_kind)
                      ]
                    }
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-lg font-bold">
                      {(r.plan_snapshot as { public_name?: string })?.public_name ?? "Proxy"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {
                        PRODUCT_KIND_LABEL[
                          asKind((r.plan_snapshot as { product_kind?: string })?.product_kind)
                        ]
                      }{" "}
                      · {r.cycle_days} dias de referência
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  {asKind((r.plan_snapshot as { product_kind?: string })?.product_kind) ===
                  "residential"
                    ? `${String((r.plan_snapshot as { config?: { traffic_gb?: number } })?.config?.traffic_gb ?? "—")} GB registrados`
                    : `${r.quantity} ${r.quantity === 1 ? "proxy" : "proxies"} no pedido`}
                </p>
                {r.is_qa && (
                  <Badge variant="outline" className="mt-3 border-warning/50 text-warning">
                    Pedido QA · sem entrega
                  </Badge>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-muted-foreground">Vencimento</p>
                    <p className="font-medium">
                      {r.cycle_end
                        ? new Date(r.cycle_end).toLocaleDateString("pt-BR")
                        : "A definir"}
                    </p>
                    {daysLeft(r.cycle_end) && (
                      <p className="text-muted-foreground">{daysLeft(r.cycle_end)}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-muted-foreground">Valor registrado no pedido</p>
                    <p className="font-medium">{brl(Number(r.total_cents))}</p>
                  </div>
                </div>
                {r.sync_error && (
                  <p className="mt-2 text-xs text-warning">
                    Status pode estar desatualizado: última sincronização falhou.
                  </p>
                )}
                {r.customer_note && (
                  <p className="mt-2 truncate text-xs text-muted-foreground">
                    Obs.: {r.customer_note}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link to="/dashboard/proxy/$id" params={{ id: r.id }}>
                      {r.status === "active" && r.has_supplier && !r.is_qa
                        ? "Dados de acesso"
                        : "Ver detalhes"}{" "}
                      <ArrowUpRight className="size-3.5" />
                    </Link>
                  </Button>
                  {r.status === "active" &&
                    r.has_supplier &&
                    !r.is_qa &&
                    asKind((r.plan_snapshot as { product_kind?: string })?.product_kind) !==
                      "residential" && <ProxyTestDialog subscriptionId={r.id} />}
                  {(r.status === "active" ||
                    r.status === "renewal_window" ||
                    r.status === "expired") &&
                    !r.is_qa && (
                      <ProxyRenewDialog
                        code={proxyCode(r.number)}
                        name={(r.plan_snapshot as { public_name?: string })?.public_name ?? "Proxy"}
                        cycleDays={r.cycle_days}
                        cycleEnd={r.cycle_end}
                      />
                    )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {Math.min(page, pages)} de {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Próxima
          </Button>
        </div>
      )}
    </div>
  );
}
