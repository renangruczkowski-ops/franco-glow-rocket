import { SmsReceipt } from "./receipt";
import { SmsViewTabs } from "./view-tabs";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, MessageSquare, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth-context";
import { getSmsActivation, getSmsHistory } from "@/lib/sms-brasil.functions";
import { money, type SmsActivation } from "@/lib/sms-brasil/domain";
import { CopyButton, SmsError, SmsLogin, StatusBadge, useSmsAccount, WalletStrip } from "./shared";

import { SmsActivationContent } from "./activation-content";
import { statusLabels, type SmsStatus } from "@/lib/sms-brasil/domain";

export function SmsActivations() {
  const { user, loading } = useAuth();
  const account = useSmsAccount();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [date, setDate] = useState("");
  const getHistory = useServerFn(getSmsHistory);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  const history = useInfiniteQuery({
    queryKey: ["sms-history", user?.id, query, status, date],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      getHistory({
        data: {
          page: pageParam,
          search: query,
          status: status as "all" | SmsStatus,
          ...(date ? { from: date, to: date } : {}),
        },
      }),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    enabled: Boolean(user),
    retry: false,
  });
  if (loading) return <Skeleton className="mx-auto my-12 h-80 max-w-6xl" />;
  if (!user) return <SmsLogin />;
  const list = [
    ...new Map(
      (history.data?.pages.flatMap((p) => p.activations) ?? []).map((a) => [a.id, a]),
    ).values(),
  ];
  return (
    <main className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase text-sms-secondary">
            SUA CONTA / SMS BRASIL
          </p>
          <h1 className="mt-3 text-3xl font-bold">Minhas ativações</h1>
        </div>
        <Button asChild className="h-11">
          <Link to="/sms">
            Escolher serviço <ArrowRight />
          </Link>
        </Button>
      </div>
      <WalletStrip />
      <section className="grid grid-cols-2 gap-5 border-b border-border py-7 md:grid-cols-4">
        {[
          ["Ativações", account.data?.summary.total ?? 0],
          ["Aguardando", account.data?.summary.awaiting ?? 0],
          ["Finalizadas", account.data?.summary.finished ?? 0],
          ["Canceladas", account.data?.summary.cancelled ?? 0],
        ].map(([label, count]) => (
          <div key={label}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 text-3xl font-bold">
              {account.isPending || account.error ? "—" : count}
            </p>
          </div>
        ))}
      </section>
      <div className="my-6 flex flex-wrap gap-3">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="absolute left-3 top-3.5 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar número ou serviço"
            placeholder="Número ou serviço"
            className="h-11 pl-10"
          />
        </div>
        <select
          aria-label="Filtrar estado"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="sms-select"
        >
          <option value="all">Todos os estados</option>
          <option value="awaiting">Aguardando SMS</option>
          <option value="received">Código recebido</option>
          <option value="finished">Finalizado</option>
          <option value="cancelled">Cancelado</option>
          <option value="expired">Expirado</option>
          <option value="review">Em revisão</option>
          <option value="failed">Erro</option>
          <option value="preparing">Preparando</option>
        </select>
        <Input
          type="date"
          aria-label="Data da compra"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="h-11 w-auto"
        />
      </div>
      <SmsViewTabs
        label="Estados das ativações"
        options={(
          [
            "all",
            "awaiting",
            "received",
            "finished",
            "cancelled",
            "expired",
            "review",
            "failed",
            "preparing",
          ] as const
        ).map((s) => [s, s === "all" ? "Todas" : statusLabels[s]])}
        value={status}
        onChange={setStatus}
        panelId="sms-history-panel"
      />
      <div
        id="sms-history-panel"
        role="tabpanel"
        aria-labelledby={`sms-history-panel-tab-${status}`}
        tabIndex={0}
      >
        {history.isPending ? (
          <div className="space-y-3" role="status" aria-label="Carregando ativações">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="sms-activation-row sms-activation-placeholder" />
            ))}
            <span className="sr-only">Carregando ativações</span>
          </div>
        ) : history.error && !list.length ? (
          <SmsError
            message="Não foi possível consultar suas ativações."
            retry={() => void history.refetch()}
          />
        ) : !list.length ? (
          <div className="border-y border-border py-20 text-center">
            <MessageSquare className="mx-auto size-12 text-sms-secondary" />
            <h2 className="mt-5 text-xl font-bold">
              {query || status !== "all" || date
                ? "Nenhuma ativação encontrada"
                : "Você ainda não tem ativações"}
            </h2>
            <Button asChild variant="outline" className="mt-5 h-11">
              <Link to="/sms">Consultar serviços</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((a) => (
              <ActivationRow key={a.id} activation={a} />
            ))}
            {history.isFetchNextPageError && (
              <SmsError
                message="Não foi possível carregar a próxima página; seus registros anteriores foram preservados."
                retry={() => void history.fetchNextPage()}
              />
            )}
            {history.hasNextPage && (
              <Button
                variant="outline"
                disabled={history.isFetchingNextPage}
                onClick={() => void history.fetchNextPage()}
              >
                {history.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
              </Button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
function ActivationRow({ activation: a }: { activation: SmsActivation }) {
  return (
    <article className="sms-activation-row flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-5">
      <div className="min-w-0">
        <h2 className="font-bold">{a.service_name}</h2>
        <p className="mt-2 font-mono text-lg">{a.phone ?? "Número ainda indisponível"}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {new Date(a.created_at).toLocaleString("pt-BR")} · {money(a.price_cents)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={a.status} />
        {a.phone && <CopyButton value={a.phone} label="Copiar número" />}
        <Button asChild variant="outline" className="h-11">
          <Link to="/sms/ativacoes/$id" params={{ id: a.id }}>
            Ver detalhes <ArrowRight />
          </Link>
        </Button>
      </div>
    </article>
  );
}
export function SmsActivationDetail({ id }: { id: string }) {
  const { user, loading } = useAuth();
  const get = useServerFn(getSmsActivation);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const activation = useQuery({
    queryKey: ["sms-activation", user?.id, id],
    queryFn: () => get({ data: { id } }),
    enabled: Boolean(user),
    retry: false,
  });
  const a = activation.data;
  async function update() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await activation.refetch({ throwOnError: true });
      await qc.invalidateQueries({ queryKey: ["sms-account"] });
      await qc.invalidateQueries({ queryKey: ["sms-receipt", user?.id, id] });
    } catch {
      setError("Não foi possível reler o registro salvo.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!a?.expires_at) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [a?.expires_at]);
  if (loading) return <Skeleton className="mx-auto my-12 h-80 max-w-4xl" />;
  if (!user) return <SmsLogin />;
  return (
    <main className="mx-auto max-w-5xl px-5 py-10 lg:px-8">
      <Button asChild variant="ghost">
        <Link to="/sms/ativacoes">
          <ArrowLeft />
          Minhas ativações
        </Link>
      </Button>
      {activation.isPending ? (
        <Skeleton className="mt-6 h-96" />
      ) : activation.error || !a ? (
        <SmsError
          message={error || "Ativação não encontrada ou indisponível para sua conta."}
          retry={() => void update()}
        />
      ) : (
        <>
          <div className="mt-8 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs text-sms-secondary">🇧🇷 BRASIL / {a.service_name}</p>
              <h1 className="mt-3 text-3xl font-bold">Sua ativação SMS</h1>
            </div>
            <StatusBadge status={a.status} />
          </div>
          <SmsActivationContent activation={a} now={now} />
          <dl className="grid gap-5 border-t border-border py-6 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Preço da ativação</dt>
              <dd className="mt-1 font-semibold">{money(a.price_cents)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Criada em</dt>
              <dd className="mt-1">{new Date(a.created_at).toLocaleString("pt-BR")}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted-foreground">Ativação</dt>
              <dd className="mt-1 break-all font-mono text-xs">{a.id}</dd>
            </div>
          </dl>
          <SmsReceipt id={a.id} userId={user.id} />
          {error && <SmsError message={error} />}
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              variant="outline"
              className="h-11"
              disabled={busy}
              onClick={() => void update()}
            >
              <RefreshCw className={busy ? "animate-spin" : ""} />
              {busy ? "Atualizando…" : "Reler registro"}
            </Button>
            <Button
              variant="outline"
              className="h-11"
              disabled
              title="As regras de cancelamento ainda não estão confirmadas"
            >
              Cancelar ativação
            </Button>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Cancelamento e eventual devolução dependem das regras do fornecedor. Não há estorno
            automático nesta etapa.
          </p>
        </>
      )}
    </main>
  );
}
