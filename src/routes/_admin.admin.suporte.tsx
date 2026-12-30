import { SupportPlainText } from "@/components/support-plain-text";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SUPPORT_POLL_MS, formatUpdatedAt, supportLiveOptions } from "@/lib/support-live";
import { useSupportUnread } from "@/components/admin-shell";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Filter,
  Headset,
  Inbox,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  UserCheck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { LegacySupportHistory } from "@/components/admin-legacy-history";
import { QueryErrorState } from "@/components/query-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteQuickReply,
  getSupportMetrics,
  getTicketThread,
  listSupportTickets,
  replyTicketAsAdmin,
  saveQuickReply,
  updateTicket,
} from "@/lib/admin-crm.functions";

const title = "Suporte | Admin Franco";
const description = "Atendimento, chamados e respostas rápidas da Franco Contingência.";

export const Route = createFileRoute("/_admin/admin/suporte")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SupportPage,
});

const STATUS_LABEL: Record<string, string> = {
  open: "Aberto",
  in_progress: "Em análise",
  waiting_customer: "Aguardando cliente",
  closed: "Fechado",
};
const STATUS_TONE: Record<string, string> = {
  open: "border-primary/50 bg-primary/10 text-primary",
  in_progress: "border-warning/50 bg-warning/10 text-warning",
  waiting_customer: "border-warning/50 bg-warning/10 text-warning",
  resolved: "border-success/50 bg-success/10 text-success",
  closed: "border-border bg-muted text-muted-foreground",
};
const PRIORITY_LABEL: Record<string, string> = {
  low: "Baixa",
  normal: "Normal",
  high: "Alta",
  urgent: "Urgente",
};

function SupportPage() {
  const fetchTickets = useServerFn(listSupportTickets);
  const fetchThread = useServerFn(getTicketThread);
  const fetchMetrics = useServerFn(getSupportMetrics);
  const reply = useServerFn(replyTicketAsAdmin);
  const update = useServerFn(updateTicket);
  const saveReply = useServerFn(saveQuickReply);
  const removeReply = useServerFn(deleteQuickReply);
  const queryClient = useQueryClient();
  // Simulação local (?demo=1): dados fictícios em memória, nada é gravado nem enviado.
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    setDemo(new URLSearchParams(window.location.search).get("demo") === "1");
  }, []);
  const wait = () => new Promise((r) => setTimeout(r, 2500));

  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [page, setPage] = useState(1);
  const [openTicket, setOpenTicket] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickForm, setQuickForm] = useState({
    id: undefined as string | undefined,
    title: "",
    body: "",
    active: true,
    sortOrder: 0,
  });

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-tickets", status, priority, page, demo],
    queryFn: () =>
      demo ? Promise.resolve(DEMO_LIST) : fetchTickets({ data: { status, priority, page } }),
    ...supportLiveOptions(true),
  });
  const unread = useSupportUnread(true);
  const metrics = useQuery({
    queryKey: ["admin-support-metrics", demo],
    queryFn: () =>
      demo
        ? Promise.resolve({
            total: 2,
            open: 1,
            resolved: 1,
            urgent: 0,
            averageResolutionHours: 3 as number | null,
          })
        : fetchMetrics(),
  });
  const thread = useQuery({
    queryKey: ["admin-ticket-thread", openTicket, demo],
    queryFn: async () => {
      if (demo) return DEMO_THREAD as unknown as Awaited<ReturnType<typeof fetchThread>>;
      const r = await fetchThread({ data: { id: openTicket! } });
      void queryClient.invalidateQueries({ queryKey: ["admin-support-unread"] });
      return r;
    },
    enabled: Boolean(openTicket),
    // Atualiza sozinho (~10s) só com a conversa aberta e o chamado não encerrado; para ao fechar.
    refetchInterval: (query) =>
      openTicket &&
      (query.state.data as { ticket?: { status?: string } } | undefined)?.ticket?.status !==
        "closed"
        ? SUPPORT_POLL_MS
        : false,
    refetchIntervalInBackground: false,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-tickets"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-ticket-thread"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-support-metrics"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-support-unread"] });
  };
  const send = useMutation({
    mutationFn: () => (demo ? wait() : reply({ data: { id: openTicket!, body: message.trim() } })),
    onSuccess: () => {
      toast.success(demo ? "Simulação: nada foi enviado." : "Resposta enviada ao cliente.");
      setMessage("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const patch = useMutation({
    mutationFn: (input: {
      id: string;
      status?: "open" | "in_progress" | "waiting_customer" | "closed";
      priority?: "low" | "normal" | "high" | "urgent";
      assignToMe?: boolean;
    }) => (demo ? wait() : update({ data: input })),
    onSuccess: () => {
      toast.success(demo ? "Simulação: nada foi alterado." : "Chamado atualizado.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const persistQuick = useMutation({
    mutationFn: () =>
      saveReply({
        data: {
          id: quickForm.id,
          title: quickForm.title.trim(),
          body: quickForm.body.trim(),
          active: quickForm.active,
          sortOrder: quickForm.sortOrder,
        },
      }),
    onSuccess: () => {
      toast.success("Resposta rápida salva.");
      setQuickOpen(false);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const dropQuick = useMutation({
    mutationFn: (id: string) => removeReply({ data: { id } }),
    onSuccess: () => {
      toast.success("Resposta rápida removida.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / 20));

  return (
    <AdminSection
      eyebrow="Clientes"
      title="Atendimento e chamados"
      description="Chamados reais dos clientes, com respostas, prioridade, responsável e respostas rápidas configuráveis."
      icon={LifeBuoy}
    >
      {isError && (
        <div className="mt-6">
          <QueryErrorState
            error={error}
            onRetry={() => void refetch()}
            retrying={isFetching}
            what="os chamados"
          />
        </div>
      )}

      {metrics.isError ? (
        <div className="mt-8">
          <QueryErrorState
            error={metrics.error}
            onRetry={() => void metrics.refetch()}
            retrying={metrics.isFetching}
            what="as métricas de atendimento"
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(
            [
              ["Chamados", metrics.data?.total ?? 0, Inbox, "text-primary"],
              ["Em aberto", metrics.data?.open ?? 0, MessageSquare, "text-warning"],
              ["Resolvidos", metrics.data?.resolved ?? 0, CheckCircle2, "text-success"],
              [
                "Tempo médio",
                metrics.data?.averageResolutionHours === null ||
                metrics.data?.averageResolutionHours === undefined
                  ? "Sem dados"
                  : `${metrics.data.averageResolutionHours}h`,
                Clock,
                "text-primary",
              ],
            ] as const
          ).map(([name, value, Icon, tone]) => (
            <div
              key={name}
              className="sup-card sup-fade rounded-xl border border-primary/25 bg-surface p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">{name}</p>
                <Icon className={`size-4 ${tone}`} />
              </div>
              <p className="mt-1 text-2xl font-semibold">
                {metrics.isLoading ? <Skeleton className="h-7 w-12" /> : value}
              </p>
            </div>
          ))}
        </div>
      )}

      {demo && (
        <p className="mt-6 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
          Simulação local com dados fictícios: nada é gravado nem enviado.
        </p>
      )}
      <div className="mt-6 grid gap-3 rounded-xl border border-primary/25 bg-surface p-3 shadow-sm sm:flex sm:flex-wrap sm:items-end">
        <p className="flex items-center gap-2 text-sm font-semibold sm:self-center">
          <Filter className="size-4 text-primary" />
          Filtros
        </p>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Situação
          <select
            aria-label="Situação do chamado"
            className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground sm:w-56"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">Todas as situações</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Prioridade
          <select
            aria-label="Prioridade"
            className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground sm:w-56"
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">Todas as prioridades</option>
            {Object.entries(PRIORITY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <span className="justify-self-start rounded-full border border-border px-3 py-1 text-sm text-muted-foreground sm:self-center">
          {data?.total ?? 0} chamado(s)
        </span>
      </div>

      {isLoading ? (
        <div className="mt-6 grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <ul className="mt-6 grid gap-3">
          {(data?.tickets ?? []).map((ticket) => {
            const selected = openTicket === ticket.id;
            const busy = patch.isPending && patch.variables?.id === ticket.id;
            const last = (ticket as { last_reply_at?: string | null }).last_reply_at;
            return (
              <li
                key={ticket.id}
                className={`sup-card sup-fade rounded-xl border bg-surface p-4 shadow-sm ${selected ? "border-primary ring-2 ring-primary/40" : "border-border"} ${busy ? "opacity-70" : ""}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                        #{ticket.ticket_number}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[ticket.status] ?? "border-border text-muted-foreground"}`}
                      >
                        {STATUS_LABEL[ticket.status] ?? ticket.status}
                      </span>
                      {unread.data?.byTicket[ticket.id] && (
                        <span className="rounded-full bg-destructive px-2 py-0.5 text-[11px] font-bold text-destructive-foreground">
                          {unread.data.byTicket[ticket.id] === "new" ? "Novo" : "Mensagem não lida"}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 break-words text-base font-semibold">
                      <SupportPlainText text={ticket.subject} />
                    </p>
                    <p className="mt-1 flex min-w-0 items-center gap-1 text-sm">
                      <UserRound className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate">{ticket.customer}</span>
                      <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                        · {ticket.customerEmail}
                      </span>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="size-3" />
                        Aberto {new Date(ticket.created_at).toLocaleString("pt-BR")}
                      </span>
                      {last && (
                        <span>Última resposta {new Date(last).toLocaleString("pt-BR")}</span>
                      )}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    className="sup-btn"
                    onClick={() => {
                      setOpenTicket(ticket.id);
                      setMessage("");
                    }}
                  >
                    <MessageSquare className="mr-1 size-4" />
                    Abrir
                  </Button>
                </div>
                <div className="mt-3 grid gap-2 border-t border-border pt-3 sm:flex sm:flex-wrap sm:items-center">
                  <select
                    aria-label="Prioridade do chamado"
                    disabled={busy}
                    className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm sm:flex-none"
                    value={ticket.priority ?? "normal"}
                    onChange={(event) =>
                      patch.mutate({
                        id: ticket.id,
                        priority: event.target.value as "low" | "normal" | "high" | "urgent",
                      })
                    }
                  >
                    {Object.entries(PRIORITY_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        Prioridade: {label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Situação atual"
                    disabled={busy}
                    className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm sm:flex-none"
                    value={ticket.status}
                    onChange={(event) =>
                      patch.mutate({
                        id: ticket.id,
                        status: event.target.value as
                          "open" | "in_progress" | "waiting_customer" | "closed",
                      })
                    }
                  >
                    {Object.entries(STATUS_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    variant="outline"
                    className="sup-btn"
                    disabled={busy}
                    onClick={() => patch.mutate({ id: ticket.id, assignToMe: true })}
                  >
                    {busy ? (
                      <Loader2 className="mr-1 size-4 animate-spin" />
                    ) : (
                      <UserCheck className="mr-1 size-4" />
                    )}
                    {busy ? "Salvando..." : "Assumir"}
                  </Button>
                </div>
              </li>
            );
          })}
          {(data?.tickets.length ?? 0) === 0 && (
            <li className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
              Nenhum chamado com esses filtros.
            </li>
          )}
        </ul>
      )}

      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-muted-foreground">
          Página {page} de {pages}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Próxima
          </Button>
        </div>
      </div>

      <div className="mt-8 rounded-xl border border-primary/25 bg-surface p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <MessageSquare className="size-4 text-primary" />
            Respostas rápidas
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setQuickForm({ id: undefined, title: "", body: "", active: true, sortOrder: 0 });
              setQuickOpen(true);
            }}
          >
            <Plus className="mr-2 size-4" />
            Nova resposta
          </Button>
        </div>
        {(data?.quickReplies.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhuma resposta rápida cadastrada.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {data?.quickReplies.map((item) => (
              <li
                key={item.id}
                className="sup-card flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {item.title} {!item.active && <Badge variant="outline">Inativa</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">{item.body.slice(0, 120)}</p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setQuickForm({
                        id: item.id,
                        title: item.title,
                        body: item.body,
                        active: item.active,
                        sortOrder: item.sort_order,
                      });
                      setQuickOpen(true);
                    }}
                  >
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={dropQuick.isPending}
                    onClick={() => dropQuick.mutate(item.id)}
                  >
                    {dropQuick.isPending && dropQuick.variables === item.id
                      ? "Removendo..."
                      : "Remover"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Dialog
        open={Boolean(openTicket)}
        onOpenChange={(value) => {
          if (!value) setOpenTicket(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Chamado #{thread.data?.ticket.ticket_number ?? ""}</DialogTitle>
          </DialogHeader>
          {thread.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : thread.isError ? (
            <QueryErrorState
              error={thread.error}
              onRetry={() => void thread.refetch()}
              retrying={thread.isFetching}
              what="a conversa do chamado"
            />
          ) : (
            thread.data && (
              <div className="space-y-4 text-sm">
                <p className="font-medium">
                  <SupportPlainText text={thread.data.ticket.subject} />
                </p>
                {thread.data.ticket.status !== "closed" && (
                  <p className="text-xs text-muted-foreground" aria-live="polite">
                    {thread.isRefetchError
                      ? "Não foi possível atualizar agora; tentaremos de novo em instantes."
                      : `Atualiza automaticamente · última atualização ${formatUpdatedAt(thread.dataUpdatedAt)}`}
                  </p>
                )}
                <div className="space-y-2">
                  {thread.data.messages.map((m) => {
                    const team = m.sender_kind !== "customer";
                    return (
                      <div key={m.id} className={`flex ${team ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[88%] rounded-xl border p-3 ${team ? "border-primary/40 bg-primary/10" : "border-border bg-background"}`}
                        >
                          <p
                            className={`flex items-center gap-1 text-xs font-semibold ${team ? "text-primary" : "text-muted-foreground"}`}
                          >
                            {team ? (
                              <Headset className="size-3.5" />
                            ) : (
                              <UserRound className="size-3.5" />
                            )}
                            {team ? "Equipe Franco" : "Cliente"}{" "}
                            <span className="font-normal text-muted-foreground">
                              · {new Date(m.created_at).toLocaleString("pt-BR")}
                            </span>
                          </p>
                          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                            <SupportPlainText text={m.body} />
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  {thread.data.messages.length === 0 && (
                    <p className="text-muted-foreground">Sem mensagens neste chamado.</p>
                  )}
                </div>
                {(data?.quickReplies ?? []).filter((q) => q.active).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {data?.quickReplies
                      .filter((q) => q.active)
                      .map((q) => (
                        <Button
                          key={q.id}
                          size="sm"
                          variant="outline"
                          onClick={() => setMessage(q.body)}
                        >
                          {q.title}
                        </Button>
                      ))}
                  </div>
                )}
                <Textarea
                  rows={4}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Escreva a resposta ao cliente"
                />
                <Button
                  className="sup-btn w-full sm:w-auto"
                  onClick={() => send.mutate()}
                  disabled={send.isPending || message.trim().length < 2}
                >
                  {send.isPending ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Send className="mr-2 size-4" />
                  )}
                  {send.isPending ? "Enviando..." : "Responder cliente"}
                </Button>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {quickForm.id ? "Editar resposta rápida" : "Nova resposta rápida"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label className="text-xs text-muted-foreground">Título</Label>
              <Input
                value={quickForm.title}
                onChange={(event) => setQuickForm((f) => ({ ...f, title: event.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label className="text-xs text-muted-foreground">Texto</Label>
              <Textarea
                rows={5}
                value={quickForm.body}
                onChange={(event) => setQuickForm((f) => ({ ...f, body: event.target.value }))}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={quickForm.active}
                onChange={(event) => setQuickForm((f) => ({ ...f, active: event.target.checked }))}
              />
              Ativa
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQuickOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => persistQuick.mutate()}
              disabled={
                persistQuick.isPending ||
                quickForm.title.trim().length < 2 ||
                quickForm.body.trim().length < 2
              }
            >
              {persistQuick.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LegacySupportHistory />
    </AdminSection>
  );
}

const DEMO_NOW = "2026-10-19T15:00:00.000Z";
const DEMO_LIST = {
  total: 2,
  tickets: [
    {
      id: "demo-1",
      ticket_number: 9001,
      status: "open",
      priority: "high",
      subject:
        "[Simulação] Não consigo ver os dados da minha compra com um assunto bem longo para conferir a quebra de linha",
      customer: "Cliente Fictício",
      customerEmail: "cliente.ficticio@exemplo.dev",
      created_at: DEMO_NOW,
      last_reply_at: DEMO_NOW,
    },
    {
      id: "demo-2",
      ticket_number: 9002,
      status: "closed",
      priority: "normal",
      subject: "[Simulação] Dúvida sobre pagamento",
      customer: "Outra Pessoa",
      customerEmail: "outra@exemplo.dev",
      created_at: DEMO_NOW,
      last_reply_at: null,
    },
  ],
  quickReplies: [
    {
      id: "q1",
      title: "Saudação",
      body: "Olá! Já estamos verificando seu chamado.",
      active: true,
      sort_order: 0,
    },
  ],
} as never;
const DEMO_THREAD = {
  ticket: {
    ticket_number: 9001,
    subject: "[Simulação] Não consigo ver os dados da minha compra",
    status: "open",
  },
  messages: [
    {
      id: "m1",
      sender_kind: "customer",
      created_at: DEMO_NOW,
      body: "Olá, comprei ontem e não encontro os dados. Pode ajudar?",
    },
    {
      id: "m2",
      sender_kind: "admin",
      created_at: DEMO_NOW,
      body: "Olá! Abra Minhas compras → Ver produto. Link de exemplo: https://exemplo.dev/um-endereco-muito-longo-para-testar-quebra-sem-rolagem-horizontal",
    },
    { id: "m3", sender_kind: "customer", created_at: DEMO_NOW, body: "Encontrei, obrigado!" },
  ],
};
