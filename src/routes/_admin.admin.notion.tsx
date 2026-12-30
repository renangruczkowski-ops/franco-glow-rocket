import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { notionBmReviewReasons } from "@/lib/notion-bm-eligibility";
import { useState } from "react";
import { RefreshCw, Pause, Play, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/query-state";
import { isAccessDenied } from "@/lib/query-errors";
import {
  prepareNotionWebhook,
  getNotionWebhookState,
  activateNotionWebhook,
  getNotionSyncStatus,
  moveNotionItemToProducts,
  resolveNotionConflict,
  runNotionSyncNow,
  setNotionSyncPaused,
} from "@/lib/notion-sync.functions";

export const Route = createFileRoute("/_admin/admin/notion")({
  head: () => ({
    meta: [
      { title: "Sincronização Notion | Admin Franco" },
      {
        name: "description",
        content: "Revisão da sincronização e conexão Notion no Admin Franco.",
      },
      { property: "og:title", content: "Sincronização Notion | Admin Franco" },
      {
        property: "og:description",
        content: "Revisão da sincronização e conexão Notion no Admin Franco.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotionSyncPage,
});

const fmt = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "Nunca";

type Run = {
  id: string;
  trigger_kind: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  added: number;
  updated: number;
  removed: number;
  conflicts: number;
  error: string | null;
  summary: {
    details?: string[];
    recordedConflicts?: number;
    duplicatesIgnored?: number;
    conflictRegistrationFailures?: number;
  };
};
type Conflict = { id: string; notion_title: string | null; reason: string; created_at: string };
type PendingBm = {
  id: string;
  title: string;
  category: string | null;
  price_cents: number | null;
  info: string | null;
  available: boolean;
  moved_bm_stock_id: string | null;
  last_synced_at: string | null;
  sold_at?: string | null;
  missing_since?: string | null;
};

function stagingStatus(p: PendingBm): {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  if (p.sold_at) return { label: "Venda confirmada no Notion", variant: "destructive" };
  if (p.missing_since) return { label: "Ausente no Notion — conferir", variant: "outline" };
  if (p.moved_bm_stock_id) return { label: "Já está nos produtos", variant: "default" };
  if (!p.available) return { label: "Indisponível no Notion", variant: "destructive" };
  if (notionBmReviewReasons(p).length) return { label: "Analisar dados", variant: "outline" };
  return { label: "Pronto para vender", variant: "secondary" };
}

const brl = (cents: number | null) =>
  cents === null
    ? "Sem preço"
    : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const TRIGGER_LABEL: Record<string, string> = {
  manual: "Manual",
  webhook: "Webhook",
  poll: "Automática",
};
const STATUS_LABEL: Record<string, string> = {
  ok: "Concluída",
  error: "Erro",
  running: "Em andamento",
  paused: "Pausada",
};

function NotionSyncPage() {
  const qc = useQueryClient();
  const statusFn = useServerFn(getNotionSyncStatus);
  const syncFn = useServerFn(runNotionSyncNow);
  const pauseFn = useServerFn(setNotionSyncPaused);
  const resolveFn = useServerFn(resolveNotionConflict);
  const publishFn = useServerFn(moveNotionItemToProducts);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"sync" | "sold" | "review">("sync");
  const [analyzing, setAnalyzing] = useState<string | null>(null);

  const q = useQuery({ queryKey: ["notion-sync"], queryFn: () => statusFn({}) });
  const d = q.data;

  const allItems = (d?.pendingReview ?? []) as PendingBm[];
  const items = allItems.filter((p) =>
    view === "sold"
      ? !!p.sold_at
      : view === "review"
        ? !p.moved_bm_stock_id && notionBmReviewReasons(p).length > 0
        : !p.sold_at,
  );

  const refresh = () => qc.invalidateQueries({ queryKey: ["notion-sync"] });

  const syncNow = async () => {
    setBusy(true);
    try {
      const r = await syncFn({});
      if (!r.ok) toast.info(r.message);
      else {
        const message = `Sincronização concluída: ${r.added} novo(s), ${r.updated} atualizado(s), ${r.removed} retirado(s), ${r.conflicts} conflito(s) registrado(s), ${r.duplicatesIgnored} duplicata(s) ignorada(s), ${r.conflictRegistrationFailures} falha(s) de registro.`;
        if (r.conflictRegistrationFailures > 0) toast.warning(message);
        else toast.success(message);
      }
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha na sincronização.");
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const togglePause = async () => {
    if (!d) return;
    setBusy(true);
    try {
      await pauseFn({ data: { paused: !d.paused } });
      toast.success(!d.paused ? "Sincronização pausada." : "Sincronização retomada.");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao alterar a pausa.");
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (id: string) => {
    try {
      await resolveFn({ data: { id } });
      toast.success("Conflito marcado como revisado.");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao revisar conflito.");
    }
  };

  const publish = async (id: string) => {
    try {
      await publishFn({ data: { id } });
      toast.success("Item movido para os produtos da loja.");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao mover para os produtos.");
    }
  };

  const lastRun = d?.runs?.[0] as Run | undefined;

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">
          Sincronização Notion → BMs com Gastos
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          O Notion controla título, categoria, preço, informações e disponibilidade. O site controla
          vendas, pedidos e entregas. Ativos entram primeiro na área de revisão. A publicação
          automática só é liberada quando a escrita no catálogo for autorizada. BM vendida no site
          nunca volta ao estoque. Se a conexão falhar, o catálogo é preservado.
        </p>
      </div>

      {q.isError ? (
        <QueryErrorState
          error={q.error}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
          what="o estado da sincronização"
        />
      ) : q.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !d ? (
        <p className="text-sm text-muted-foreground">
          Não foi possível carregar o estado da sincronização.
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs text-muted-foreground">Estado</p>
              <p className="mt-1 flex items-center gap-2 font-semibold">
                {d.paused ? (
                  <>
                    <Pause className="h-4 w-4 text-amber-500" /> Pausada
                  </>
                ) : d.connectionMode === "missing" ? (
                  <>
                    <AlertTriangle className="h-4 w-4 text-amber-500" /> Sem API
                  </>
                ) : d.automaticEnabled ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Agendamento habilitado
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-muted-foreground" /> Modo manual
                  </>
                )}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs text-muted-foreground">Última sincronização com sucesso</p>
              <p className="mt-1 font-semibold">{fmt(d.lastSuccessAt)}</p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs text-muted-foreground">Produtos vinculados ao Notion</p>
              <p className="mt-1 font-semibold tabular-nums">{d.linkedCount}</p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs text-muted-foreground">Conflitos pendentes</p>
              <p className="mt-1 font-semibold tabular-nums">{d.conflicts.length}</p>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface p-4 text-sm">
            <h2 className="font-semibold">Configuração desta cópia</h2>
            <p className="mt-2">
              API:{" "}
              {d.connectionMode === "direct"
                ? "Token direto presente (acesso ainda deve ser validado)"
                : d.connectionMode === "gateway"
                  ? "Conector antigo configurado"
                  : "Credenciais não configuradas no servidor"}
            </p>
            <p>
              Rotina de 30 minutos:{" "}
              {d.automaticEnabled
                ? "Habilitada (depende do cron autenticado em produção)"
                : "Desabilitada"}
            </p>
            <p>
              Estoque público:{" "}
              {d.stockWriteEnabled ? "Escrita autorizada" : "Protegido — somente revisão"}
            </p>
            {!d.stockWriteEnabled && (
              <p className="mt-2 text-amber-600">
                A importação pode ser consultada e revisada sem republicar produtos da mesma base em
                duas lojas.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={syncNow} disabled={busy || d.paused}>
              <RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} /> Sincronizar
              agora
            </Button>
            <Button variant="outline" onClick={togglePause} disabled={busy}>
              {d.paused ? (
                <>
                  <Play className="mr-2 h-4 w-4" /> Retomar sincronização
                </>
              ) : (
                <>
                  <Pause className="mr-2 h-4 w-4" /> Pausar sincronização
                </>
              )}
            </Button>
          </div>

          {lastRun && (
            <div className="rounded-lg border border-border bg-surface p-5">
              <h2 className="font-semibold">Resumo da última sincronização</h2>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <Badge
                  variant={
                    lastRun.status === "ok"
                      ? "default"
                      : lastRun.status === "error"
                        ? "destructive"
                        : "secondary"
                  }
                >
                  {STATUS_LABEL[lastRun.status] ?? lastRun.status}
                </Badge>
                <span className="text-muted-foreground">
                  {TRIGGER_LABEL[lastRun.trigger_kind] ?? lastRun.trigger_kind} ·{" "}
                  {fmt(lastRun.started_at)}
                </span>
              </div>
              {lastRun.status === "ok" && (
                <p className="mt-3 text-sm">
                  <span className="font-semibold text-emerald-600">{lastRun.added} novo(s)</span> ·{" "}
                  <span className="font-semibold">{lastRun.updated} atualizado(s)</span> ·{" "}
                  <span className="font-semibold text-amber-600">
                    {lastRun.removed} retirado(s)
                  </span>{" "}
                  ·{" "}
                  <span className="font-semibold text-destructive">
                    {lastRun.summary?.recordedConflicts ?? lastRun.conflicts}{" "}
                    {lastRun.summary?.recordedConflicts === undefined
                      ? "ocorrência(s) (histórico anterior)"
                      : "conflito(s) registrado(s)"}
                  </span>
                  {lastRun.summary?.recordedConflicts !== undefined && (
                    <>
                      {" · "}
                      <span>{lastRun.summary.duplicatesIgnored ?? 0} duplicata(s) ignorada(s)</span>
                      {" · "}
                      <span className="font-semibold text-destructive">
                        {lastRun.summary.conflictRegistrationFailures ?? 0} falha(s) de registro
                      </span>
                    </>
                  )}
                </p>
              )}
              {lastRun.error && <p className="mt-3 text-sm text-destructive">{lastRun.error}</p>}
              {(lastRun.summary?.details ?? []).length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                  {(lastRun.summary?.details ?? []).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="rounded-lg border border-border bg-surface p-5">
            <div
              role="tablist"
              aria-label="Itens do Notion"
              className="flex flex-wrap gap-2 border-b border-border pb-3"
            >
              {(
                [
                  ["sync", "Sincronizados", allItems.filter((p) => !p.sold_at).length],
                  ["sold", "Vendidos", allItems.filter((p) => p.sold_at).length],
                  [
                    "review",
                    "Analisar",
                    allItems.filter(
                      (p) => !p.moved_bm_stock_id && notionBmReviewReasons(p).length > 0,
                    ).length,
                  ],
                ] as const
              ).map(([k, l, n]) => (
                <Button
                  key={k}
                  role="tab"
                  aria-selected={view === k}
                  size="sm"
                  variant={view === k ? "default" : "outline"}
                  onClick={() => setView(k)}
                >
                  {l} ({n})
                </Button>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {view === "sync"
                ? d.stockWriteEnabled
                  ? "Ativos completos podem entrar automaticamente. Os demais aguardam análise."
                  : "Modo de revisão: itens recebidos do Notion não são publicados automaticamente."
                : "BMs apagadas do Notion (vendidas) ou marcadas como VENDIDOS. Elas saem da vitrine; pedidos e histórico ficam preservados."}
            </p>
            {items.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                {view === "sync"
                  ? 'Nenhum produto sincronizado. Clique em "Sincronizar agora".'
                  : "Nenhum item vendido ainda."}
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {items.map((p) => {
                  const st = stagingStatus(p);
                  const canMove =
                    d.stockWriteEnabled &&
                    !p.sold_at &&
                    !p.missing_since &&
                    !p.moved_bm_stock_id &&
                    notionBmReviewReasons(p).length === 0;
                  return (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium">{p.title}</p>
                          <Badge variant={st.variant}>{st.label}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {p.category ?? "Sem categoria"} · {brl(p.price_cents)} ·{" "}
                          {p.sold_at
                            ? `vendido em ${fmt(p.sold_at)}`
                            : `sincronizado em ${fmt(p.last_synced_at)}`}
                        </p>
                        {p.info && (
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {p.info}
                          </p>
                        )}
                      </div>
                      {!p.moved_bm_stock_id && notionBmReviewReasons(p).length > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setAnalyzing(analyzing === p.id ? null : p.id)}
                        >
                          Analisar
                        </Button>
                      )}
                      {analyzing === p.id && (
                        <ul className="w-full text-sm text-destructive">
                          {notionBmReviewReasons(p).map((reason) => (
                            <li key={reason}>{reason}</li>
                          ))}
                        </ul>
                      )}
                      {canMove && (
                        <Button size="sm" onClick={() => publish(p.id)}>
                          Mover para produtos
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-border bg-surface p-5">
            <h2 className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-500" /> Conflitos para revisão
            </h2>
            {d.conflicts.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Nenhum conflito pendente.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {(d.conflicts as Conflict[]).map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {c.notion_title ?? "Registro do Notion"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {c.reason} · {fmt(c.created_at)}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => resolve(c.id)}>
                      Marcar como revisado
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-border bg-surface p-5">
            <h2 className="font-semibold">Histórico de sincronizações</h2>
            {d.runs.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Nenhuma sincronização executada ainda.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-4">Data</th>
                      <th className="py-2 pr-4">Origem</th>
                      <th className="py-2 pr-4">Estado</th>
                      <th className="py-2 pr-4">Novos</th>
                      <th className="py-2 pr-4">Atualizados</th>
                      <th className="py-2 pr-4">Retirados</th>
                      <th className="py-2 pr-4">Conflitos registrados</th>
                      <th className="py-2 pr-4">Duplicatas ignoradas</th>
                      <th className="py-2">Falhas de registro</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(d.runs as Run[]).map((r) => (
                      <tr key={r.id} className="border-b border-border/50">
                        <td className="py-2 pr-4 whitespace-nowrap">{fmt(r.started_at)}</td>
                        <td className="py-2 pr-4">
                          {TRIGGER_LABEL[r.trigger_kind] ?? r.trigger_kind}
                        </td>
                        <td className="py-2 pr-4">{STATUS_LABEL[r.status] ?? r.status}</td>
                        <td className="py-2 pr-4 tabular-nums">{r.added}</td>
                        <td className="py-2 pr-4 tabular-nums">{r.updated}</td>
                        <td className="py-2 pr-4 tabular-nums">{r.removed}</td>
                        <td className="py-2 pr-4 tabular-nums">
                          {r.summary?.recordedConflicts ??
                            `${r.conflicts} ocorrência(s) anterior(es)`}
                        </td>
                        <td className="py-2 pr-4 tabular-nums">
                          {r.summary?.duplicatesIgnored ?? "—"}
                        </td>
                        <td className="py-2 tabular-nums">
                          {r.summary?.conflictRegistrationFailures ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      <WebhookCard />
    </div>
  );
}

function WebhookCard() {
  const stateFn = useServerFn(getNotionWebhookState);
  const activateFn = useServerFn(activateNotionWebhook);
  const prepareFn = useServerFn(prepareNotionWebhook);
  const [setupQuery, setSetupQuery] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const q = useQuery({ queryKey: ["notion-webhook"], queryFn: () => stateFn({}), retry: false });
  const url = "https://francocontingencia.com/api/public/notion-webhook";
  if (q.isError && isAccessDenied(q.error)) return null; // restrição real permanece
  if (q.isError)
    return (
      <QueryErrorState
        error={q.error}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
        what="a conexão Notion"
      />
    );
  const w = q.data;
  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-4 space-y-2 text-sm">
      <h2 className="font-semibold">Webhook do Notion</h2>
      <p>
        URL para cadastrar no Notion:{" "}
        <code className="break-all">
          {url}
          {setupQuery}
        </code>
      </p>
      {!w ? (
        <Skeleton className="h-5 w-40" />
      ) : w.active ? (
        <p>
          Ativo desde {fmt(w.activatedAt)}. Último evento:{" "}
          {w.lastEventAt ? new Date(w.lastEventAt).toLocaleString("pt-BR") : "Não registrado"}.
        </p>
      ) : (
        <div className="space-y-2">
          {w.pendingToken && <code className="block break-all bg-muted p-2">{w.pendingToken}</code>}
          <Button
            size="sm"
            disabled={savingToken}
            onClick={async () => {
              setSavingToken(true);
              try {
                if (w.pendingToken) {
                  await activateFn({ data: { token: w.pendingToken } });
                  setSetupQuery("");
                  toast.success("Webhook ativado.");
                } else {
                  const prepared = await prepareFn({});
                  setSetupQuery(prepared.setupQuery);
                  toast.success("Verificação autorizada por 15 minutos.");
                }
                void q.refetch();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Falha ao ativar.");
              } finally {
                setSavingToken(false);
              }
            }}
          >
            {savingToken
              ? "Aguarde…"
              : w.pendingToken
                ? "Confirmar e ativar token"
                : "Preparar conexão"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void q.refetch()}
            disabled={q.isFetching}
          >
            Atualizar verificação
          </Button>
        </div>
      )}
    </div>
  );
}
