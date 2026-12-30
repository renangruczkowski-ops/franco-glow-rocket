import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Fragment, useEffect, useState } from "react";
import { ChevronLeft, KeyRound, Activity, Clock3 } from "lucide-react";
import { toast } from "sonner";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ProxyAccess } from "@/components/proxy-access";
import {
  getMyProxySubscription,
  setMyProxyAutoRenew,
  updateMyProxyNote,
} from "@/lib/proxy.functions";
import {
  isTechnicalConfigKey,
  CONFIG_LABEL,
  PRODUCT_KIND_LABEL,
  PROXY_STATUS_LABEL,
  asKind,
  proxyCode,
} from "@/lib/proxy-pricing";
import { brl, statusTone } from "@/lib/proxy";
const FAMILY_EMOJI = { datacenter: "🖥️", residential: "🏠", isp: "📡", mobile: "📱" } as const;

export const Route = createFileRoute("/_dashboard/dashboard/proxy/$id")({
  head: () => ({
    meta: [
      { title: "Pedido de proxy | Franco Contingência" },
      { name: "description", content: "Detalhes do seu pedido de proxy." },
      { property: "og:title", content: "Pedido de proxy | Franco Contingência" },
      { property: "og:description", content: "Estado e observações do pedido de teste." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProxyDetail,
});

function ProxyDetail() {
  const { id } = Route.useParams();
  const fetchOne = useServerFn(getMyProxySubscription);
  const saveNote = useServerFn(updateMyProxyNote);
  const saveRenew = useServerFn(setMyProxyAutoRenew);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["my-proxy-subscription", id],
    queryFn: () => fetchOne({ data: { id } }),
  });
  const [note, setNote] = useState("");
  useEffect(() => {
    if (q.data) setNote(q.data.subscription.customer_note);
  }, [q.data]);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["my-proxy-subscription", id] });
    void qc.invalidateQueries({ queryKey: ["my-proxy-subscriptions"] });
  };
  const noteM = useMutation({
    mutationFn: () => saveNote({ data: { id, note } }),
    onSuccess: () => {
      toast.success("Observação salva.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const renewM = useMutation({
    mutationFn: () => saveRenew({ data: { id, enabled: false } }),
    onSuccess: () => {
      toast.success("Marcação anterior desativada.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError)
    return (
      <div className="rounded-lg border border-border bg-surface p-6 text-center">
        <p className="font-semibold">Não foi possível carregar a assinatura.</p>
        <Button className="mt-3" variant="outline" onClick={() => void q.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  if (!q.data)
    return (
      <div className="rounded-lg border border-border bg-surface p-8 text-center">
        <p className="font-semibold">Assinatura não encontrada.</p>
        <Button asChild className="mt-4" variant="outline">
          <Link to="/dashboard/proxy">Voltar às proxies</Link>
        </Button>
      </div>
    );

  const { subscription: s, events } = q.data;
  const snap = s.plan_snapshot as {
    public_name?: string;
    product_kind?: string;
    config?: Record<string, string | number>;
    lines?: { label: string; cents: number }[];
  };

  return (
    <div>
      <Link
        to="/dashboard/proxy"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" /> Minhas proxies
      </Link>
      <DashboardPageHeader
        title={`${proxyCode(s.number)} · ${snap?.public_name ?? "Proxy"}`}
        description={`Pedido criado em ${new Date(s.created_at).toLocaleString("pt-BR")}`}
        action={
          <Badge variant="outline" className={statusTone(s.status)}>
            {PROXY_STATUS_LABEL[s.status] ?? s.status}
          </Badge>
        }
      />
      <div
        className={`proxy-review-band proxy-kind-${asKind(snap?.product_kind)} mb-5 flex flex-wrap items-center gap-4`}
      >
        <span className="proxy-kind-symbol" aria-hidden="true">
          {FAMILY_EMOJI[asKind(snap?.product_kind)]}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase">
            {PRODUCT_KIND_LABEL[asKind(snap?.product_kind)]} · {s.is_qa ? "Pedido QA" : "Pedido"}
          </p>
          <p className="mt-1 font-display text-lg font-bold">{snap?.public_name ?? "Proxy"}</p>
          <p className="text-xs text-muted-foreground">
            {s.cycle_end
              ? `Vence em ${new Date(s.cycle_end).toLocaleDateString("pt-BR")}`
              : "Ciclo não iniciado"}{" "}
            ·{" "}
            {s.is_qa
              ? "sem entrega ou cobrança"
              : s.status === "active"
                ? "acesso disponível abaixo"
                : "consulte o estado do pedido"}
          </p>
        </div>
        <span className="font-display text-xl font-bold">
          {brl(Number(s.total_cents))}
          <span className="block text-xs font-normal text-muted-foreground">
            valor registrado, não de renovação
          </span>
        </span>
      </div>
      {s.is_qa && (
        <p className="mb-4 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-xs">
          Pedido de teste: nenhum valor foi cobrado e nenhuma proxy real foi criada.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-surface p-5 text-sm">
          <h2 className="flex items-center gap-2 font-display font-bold">
            <Clock3 className="size-4 text-brand-light" /> Dados do pedido
          </h2>
          <dl className="mt-3 grid grid-cols-[minmax(0,42%)_minmax(0,1fr)] gap-x-3 gap-y-3 break-words">
            <dt className="text-muted-foreground">Tipo</dt>
            <dd>{PRODUCT_KIND_LABEL[asKind(snap?.product_kind)]}</dd>
            {snap?.config ? (
              Object.entries(snap.config)
                .filter(([k]) => !isTechnicalConfigKey(k))
                .map(([k, v]) => (
                  <Fragment key={k}>
                    <dt className="text-muted-foreground">{CONFIG_LABEL[k] ?? k}</dt>
                    <dd>{String(v)}</dd>
                  </Fragment>
                ))
            ) : (
              <>
                <dt className="text-muted-foreground">Localização</dt>
                <dd>{s.location}</dd>
                <dt className="text-muted-foreground">Protocolo</dt>
                <dd>{s.protocol}</dd>
                <dt className="text-muted-foreground">Dispositivos</dt>
                <dd>{s.devices}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Finalidade</dt>
            <dd>{s.purpose_code}</dd>
            {asKind(snap?.product_kind) !== "residential" && (
              <>
                <dt className="text-muted-foreground">Em operação</dt>
                <dd>
                  {s.operational_quantity} de {s.quantity}
                </dd>
              </>
            )}
            <dt className="text-muted-foreground">Valor registrado no pedido</dt>
            <dd>
              {brl(Number(s.total_cents))} (referência de {s.cycle_days} dias)
            </dd>
            <dt className="text-muted-foreground">Ciclo</dt>
            <dd>
              {s.cycle_start && s.cycle_end
                ? `${new Date(s.cycle_start).toLocaleDateString("pt-BR")} a ${new Date(s.cycle_end).toLocaleDateString("pt-BR")}`
                : "Não iniciado"}
            </dd>
          </dl>
          {s.cancel_reason && (
            <p className="mt-3 text-xs text-muted-foreground">
              Motivo do cancelamento: {s.cancel_reason}
            </p>
          )}
          {s.sync_error && (
            <p className="mt-3 text-xs text-warning">
              Última sincronização falhou
              {s.last_sync_at ? ` em ${new Date(s.last_sync_at).toLocaleString("pt-BR")}` : ""}. O
              status pode estar desatualizado.
            </p>
          )}
        </section>
        <section className="rounded-lg border border-border bg-surface p-5 text-sm">
          <h2 className="flex items-center gap-2 font-display font-bold">
            <KeyRound className="size-4 text-brand-light" /> Acesso
          </h2>
          <ProxyAccess
            subscriptionId={s.id}
            kind={asKind(snap?.product_kind)}
            hasSupplier={s.has_supplier}
            isQa={s.is_qa}
            onSynced={refresh}
          />
          <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
            Com erro de conexão?{" "}
            <Link
              to="/dashboard/proxy/diagnostico"
              className="font-medium text-brand-light hover:underline"
            >
              Analisar a mensagem de erro
            </Link>
            .
          </p>
        </section>
        <section className="rounded-lg border border-border bg-surface p-5 text-sm">
          <h2 className="flex items-center gap-2 font-display font-bold">
            <Activity className="size-4 text-success" /> Uso
          </h2>
          <p className="mt-3 border-l-2 border-border pl-3 text-muted-foreground">
            Ainda não há dados de uso disponíveis para este pedido.
          </p>
        </section>
        <section className="rounded-lg border border-border bg-surface p-5 text-sm">
          <h2 className="font-display font-bold">Renovação automática</h2>
          <p className="mt-3 font-medium">Em preparação</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Não há renovação nem cobrança automática disponível. O valor registrado neste pedido não
            é preço de uma futura renovação.
          </p>
          {s.auto_renew && (
            <div className="mt-3 border-t border-border pt-3">
              <p className="text-xs text-warning">
                Este pedido conserva uma marcação anterior de renovação. Ela não significa serviço
                ativo ou cobrança agendada. O histórico permanece para revisão.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                disabled={renewM.isPending}
                onClick={() => renewM.mutate()}
              >
                Desativar marcação anterior
              </Button>
            </div>
          )}
        </section>
        <section className="rounded-lg border border-border bg-surface p-5 text-sm">
          <h2 className="font-display font-bold">Observação privada</h2>
          <p className="mt-1 text-xs text-muted-foreground">Só você vê. Até 200 caracteres.</p>
          <div className="mt-3 flex gap-2">
            <Input
              aria-label="Observação"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              size="sm"
              disabled={noteM.isPending || note === s.customer_note}
              onClick={() => noteM.mutate()}
            >
              Salvar
            </Button>
          </div>
        </section>
      </div>
      <section className="mt-4 rounded-lg border border-border bg-surface p-5 text-sm">
        <h2 className="font-display text-lg font-bold">Histórico do pedido</h2>
        {events.length ? (
          <ol className="mt-4 border-l-2 border-primary/30 pl-4">
            {events.map((e) => (
              <li
                key={e.id}
                className="relative pb-5 last:pb-0 before:absolute before:-left-[1.35rem] before:top-1 before:size-2 before:rounded-full before:bg-primary"
              >
                <span className="block text-xs text-muted-foreground">
                  {new Date(e.created_at).toLocaleString("pt-BR")}
                  {e.to_status ? ` · ${PROXY_STATUS_LABEL[e.to_status] ?? e.to_status}` : ""}
                </span>
                <span>{e.description}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-muted-foreground">Nenhum evento registrado.</p>
        )}
      </section>
    </div>
  );
}
