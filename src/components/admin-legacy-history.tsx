import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Download, History, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { QueryErrorState } from "@/components/query-state";
import { isAccessDenied } from "@/lib/query-errors";
import {
  exportLegacyHistoryCsv,
  getLegacyHistorySummary,
  getLegacyOrderDetail,
  getLegacySupportTicketMessages,
  listLegacyCustomers,
  listLegacyOrders,
  listLegacySupportTickets,
  listLegacyWalletMovements,
} from "@/lib/admin-legacy-history.functions";
import { SupportPlainText } from "@/components/support-plain-text";
import {
  LEGACY_CUSTOMER_STATUS_LABEL,
  LEGACY_ORDER_STATUS_LABEL,
  LEGACY_TICKET_STATUS_LABEL,
  LEGACY_WALLET_ENTRY_LABEL,
  centsToBrl,
  type LegacyCustomerRow,
  type LegacyOrderRow,
  type LegacySupportTicketRow,
} from "@/lib/legacy-history";

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Pager({
  page,
  total,
  size,
  onPage,
}: {
  page: number;
  total: number;
  size: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>
        {total} registro(s) · página {page} de {pages}
      </span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Anterior
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}

function Notice() {
  return (
    <p className="rounded-md border border-border bg-surface p-3 text-xs leading-5 text-muted-foreground">
      Histórico recuperado do painel oficial: registros somente leitura, separados da operação
      atual. Não são contas autenticadas nem pedidos ativos, e não geram cobrança, entrega, estoque,
      pontos ou notificações. Vínculos entre clientes e pedidos só aparecem quando comprovados.
    </p>
  );
}

export function LegacyCustomersHistory() {
  const fetchList = useServerFn(listLegacyCustomers);
  const fetchSummary = useServerFn(getLegacyHistorySummary);
  const exportCsv = useServerFn(exportLegacyHistoryCsv);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "blocked" | "pending" | "unknown">("all");
  const [detail, setDetail] = useState<LegacyCustomerRow | null>(null);
  const summary = useQuery({
    queryKey: ["legacy-summary"],
    queryFn: () => fetchSummary(),
    retry: false,
  });
  const list = useQuery({
    queryKey: ["legacy-customers", page, term, status],
    queryFn: () => fetchList({ data: { page, search: term, status } }),
    retry: false,
  });
  const by = summary.data?.customers.by_status ?? {};

  const failure = summary.error ?? list.error;
  if (failure && isAccessDenied(failure)) return null; // histórico é exclusivo do Super Admin: nada a mostrar aos demais perfis
  if (failure)
    return (
      <QueryErrorState
        error={failure}
        what="o histórico recuperado"
        retrying={summary.isRefetching || list.isRefetching}
        onRetry={() => {
          void summary.refetch();
          void list.refetch();
        }}
      />
    );
  return (
    <section className="mt-8 space-y-4" aria-label="Histórico recuperado de clientes">
      <div className="flex flex-wrap items-center gap-3">
        <History className="size-5 text-brand-light" />
        <h2 className="font-display text-xl font-semibold">Histórico recuperado — clientes</h2>
        <Badge variant="outline">{summary.data?.customers.total ?? "…"} no total</Badge>
        {(["active", "blocked", "pending"] as const).map((s) => (
          <Badge key={s} variant="secondary">
            {LEGACY_CUSTOMER_STATUS_LABEL[s]}: {by[s] ?? 0}
          </Badge>
        ))}
      </div>
      <Notice />
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setTerm(search);
        }}
      >
        <div className="relative min-w-60 flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por nome ou e-mail"
            value={search}
            maxLength={120}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="rounded-md border border-border bg-background px-3 text-sm"
          aria-label="Situação"
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value as typeof status);
          }}
        >
          <option value="all">Todas</option>
          {(["active", "blocked", "pending"] as const).map((s) => (
            <option key={s} value={s}>
              {LEGACY_CUSTOMER_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            exportCsv({ data: { kind: "customers" } })
              .then((r) => {
                download("clientes-historico.csv", r.csv);
                toast.success(`${r.rows} cliente(s) exportado(s).`);
              })
              .catch((e: Error) => toast.error(e.message))
          }
        >
          <Download className="mr-2 size-4" />
          Exportar CSV
        </Button>
      </form>
      {list.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Nome</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="text-right">Total exibido</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(list.data?.rows ?? []).map((c) => (
                <TableRow key={c.id}>
                  <TableCell>{c.position ?? "—"}</TableCell>
                  <TableCell className="font-medium">{c.name || "—"}</TableCell>
                  <TableCell>{c.email ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={c.status === "active" ? "default" : "outline"}>
                      {LEGACY_CUSTOMER_STATUS_LABEL[c.status] ?? c.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">{centsToBrl(c.totalCents)}</TableCell>
                  <TableCell>
                    <Button size="sm" variant="ghost" onClick={() => setDetail(c)}>
                      Ver
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {list.data && list.data.rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Nenhum registro encontrado.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {list.data && (
        <Pager page={page} total={list.data.total} size={list.data.pageSize} onPage={setPage} />
      )}
      <Dialog open={Boolean(detail)} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{detail?.name || "Cliente histórico"}</DialogTitle>
          </DialogHeader>
          {detail && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">E-mail</dt>
              <dd>{detail.email ?? "—"}</dd>
              <dt className="text-muted-foreground">Situação original</dt>
              <dd>{detail.statusOriginal || "—"}</dd>
              <dt className="text-muted-foreground">Total exibido</dt>
              <dd>{centsToBrl(detail.totalCents)}</dd>
              <dt className="text-muted-foreground">Posição na origem</dt>
              <dd>{detail.position ?? "—"}</dd>
              <dt className="text-muted-foreground">Referência</dt>
              <dd className="break-all">{detail.sourceRef ?? "—"}</dd>
              <dt className="text-muted-foreground">Conta autenticada</dt>
              <dd>
                {detail.authLink === "none" ? "Não vinculada (ativação pendente)" : detail.authLink}
              </dd>
              <dt className="text-muted-foreground">Atualizado em</dt>
              <dd>{new Date(detail.updatedAt).toLocaleString("pt-BR")}</dd>
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function LegacyOrdersHistory() {
  const fetchList = useServerFn(listLegacyOrders);
  const fetchSummary = useServerFn(getLegacyHistorySummary);
  const exportCsv = useServerFn(exportLegacyHistoryCsv);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("");
  const [detail, setDetail] = useState<LegacyOrderRow | null>(null);
  const summary = useQuery({
    queryKey: ["legacy-summary"],
    queryFn: () => fetchSummary(),
    retry: false,
  });
  const list = useQuery({
    queryKey: ["legacy-orders", page, term, status],
    queryFn: () => fetchList({ data: { page, search: term, status } }),
    retry: false,
  });
  const fetchDetail = useServerFn(getLegacyOrderDetail);
  const detailQ = useQuery({
    queryKey: ["legacy-order-detail", detail?.sourceKey],
    queryFn: () => fetchDetail({ data: { sourceKey: detail?.sourceKey ?? "" } }),
    enabled: Boolean(detail),
    retry: false,
  });
  const by = summary.data?.orders.by_status ?? {};

  const failure = summary.error ?? list.error;
  if (failure && isAccessDenied(failure)) return null; // histórico é exclusivo do Super Admin: nada a mostrar aos demais perfis
  if (failure)
    return (
      <QueryErrorState
        error={failure}
        what="o histórico recuperado"
        retrying={summary.isRefetching || list.isRefetching}
        onRetry={() => {
          void summary.refetch();
          void list.refetch();
        }}
      />
    );
  return (
    <section className="mt-8 space-y-4" aria-label="Histórico recuperado de pedidos">
      <div className="flex flex-wrap items-center gap-3">
        <History className="size-5 text-brand-light" />
        <h2 className="font-display text-xl font-semibold">Histórico recuperado — pedidos</h2>
        <Badge variant="outline">{summary.data?.orders.total ?? "…"} no total</Badge>
        <Badge variant="secondary">Soma: {centsToBrl(summary.data?.orders.total_cents)}</Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.keys(LEGACY_ORDER_STATUS_LABEL).map((s) => (
          <Badge key={s} variant="secondary">
            {LEGACY_ORDER_STATUS_LABEL[s]}: {by[s] ?? 0}
          </Badge>
        ))}
      </div>
      <Notice />
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setTerm(search);
        }}
      >
        <div className="relative min-w-60 flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por número do pedido"
            value={search}
            maxLength={120}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="rounded-md border border-border bg-background px-3 text-sm"
          aria-label="Situação"
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value);
          }}
        >
          <option value="">Todas</option>
          {Object.entries(LEGACY_ORDER_STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            exportCsv({ data: { kind: "orders" } })
              .then((r) => {
                download("pedidos-historico.csv", r.csv);
                toast.success(`${r.rows} pedido(s) exportado(s).`);
              })
              .catch((e: Error) => toast.error(e.message))
          }
        >
          <Download className="mr-2 size-4" />
          Exportar CSV
        </Button>
      </form>
      {list.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pedido</TableHead>
                <TableHead>Data</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Pagamento</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(list.data?.rows ?? []).map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-medium">{o.orderNumber}</TableCell>
                  <TableCell>
                    {o.orderedAt
                      ? new Date(o.orderedAt).toLocaleDateString("pt-BR")
                      : o.orderedAtOriginal || "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {LEGACY_ORDER_STATUS_LABEL[o.status] ?? o.status}
                    </Badge>
                  </TableCell>
                  <TableCell>{o.method || o.payment || "—"}</TableCell>
                  <TableCell className="text-right">{centsToBrl(o.totalCents)}</TableCell>
                  <TableCell>
                    <Button size="sm" variant="ghost" onClick={() => setDetail(o)}>
                      Ver
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {list.data && list.data.rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Nenhum registro encontrado.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {list.data && (
        <Pager page={page} total={list.data.total} size={list.data.pageSize} onPage={setPage} />
      )}
      <Dialog open={Boolean(detail)} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pedido histórico {detail?.orderNumber}</DialogTitle>
          </DialogHeader>
          {detail && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Situação</dt>
              <dd>{LEGACY_ORDER_STATUS_LABEL[detail.status] ?? detail.status}</dd>
              <dt className="text-muted-foreground">Pagamento</dt>
              <dd>
                {detail.payment || "—"} {detail.method && `· ${detail.method}`}
              </dd>
              <dt className="text-muted-foreground">Total</dt>
              <dd>{centsToBrl(detail.totalCents)}</dd>
              <dt className="text-muted-foreground">Ambiente</dt>
              <dd>{detail.environment}</dd>
              <dt className="text-muted-foreground">Data original</dt>
              <dd>{detail.orderedAtOriginal || "—"}</dd>
              <dt className="text-muted-foreground">Comprador</dt>
              <dd>{detail.customerEmail ?? "Não vinculado (sem prova de correspondência)"}</dd>
              {detail.linkProof && (
                <>
                  <dt className="text-muted-foreground">Prova do vínculo</dt>
                  <dd>{detail.linkProof}</dd>
                </>
              )}
              {detailQ.data && (
                <>
                  <dt className="text-muted-foreground">Cliente</dt>
                  <dd>{detailQ.data.customerName || "—"}</dd>
                  <dt className="text-muted-foreground">Itens</dt>
                  <dd className="whitespace-pre-line break-words">
                    <SupportPlainText text={detailQ.data.itemsText || "—"} />
                  </dd>
                  <dt className="text-muted-foreground">Entrega</dt>
                  <dd>
                    {detailQ.data.deliveryRecorded
                      ? `Registrada${detailQ.data.deliveredAtOriginal ? ` em ${detailQ.data.deliveredAtOriginal}` : ""} (o conteúdo entregue não foi copiado)`
                      : "Sem registro de entrega"}
                  </dd>
                  {detailQ.data.currentStatus && detailQ.data.currentStatus !== detail.status && (
                    <>
                      <dt className="text-muted-foreground">Situação mais recente</dt>
                      <dd>
                        {LEGACY_ORDER_STATUS_LABEL[detailQ.data.currentStatus] ??
                          detailQ.data.currentStatus}{" "}
                        (painel oficial, 30/12/2026)
                      </dd>
                    </>
                  )}
                </>
              )}
            </dl>
          )}
          {detail && detailQ.isLoading && <Skeleton className="h-16 w-full" />}
          {detail && detailQ.error && (
            <p className="text-xs text-destructive">Não foi possível carregar os detalhes.</p>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function LegacySupportHistory() {
  const fetchList = useServerFn(listLegacySupportTickets);
  const fetchMessages = useServerFn(getLegacySupportTicketMessages);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<
    "all" | "Aberto" | "Em análise" | "Aguardando cliente" | "Fechado"
  >("all");
  const [detail, setDetail] = useState<LegacySupportTicketRow | null>(null);
  const list = useQuery({
    queryKey: ["legacy-support", page, term, status],
    queryFn: () => fetchList({ data: { page, search: term, status } }),
    retry: false,
  });
  const messages = useQuery({
    queryKey: ["legacy-support-messages", detail?.ticketNumber],
    queryFn: () => fetchMessages({ data: { ticketNumber: detail?.ticketNumber ?? 0 } }),
    enabled: Boolean(detail),
    retry: false,
    staleTime: 0,
  });
  if (list.error && isAccessDenied(list.error)) return null; // exclusivo do Super Admin
  if (list.error)
    return (
      <QueryErrorState
        error={list.error}
        what="o histórico de chamados"
        retrying={list.isRefetching}
        onRetry={() => void list.refetch()}
      />
    );
  return (
    <section className="mt-8 space-y-4" aria-label="Histórico recuperado de chamados">
      <div className="flex flex-wrap items-center gap-3">
        <History className="size-5 text-brand-light" />
        <h2 className="font-display text-xl font-semibold">Histórico recuperado — chamados</h2>
        <Badge variant="outline">{list.data?.total ?? "…"} chamado(s)</Badge>
      </div>
      <p className="rounded-md border border-border bg-surface p-3 text-xs leading-5 text-muted-foreground">
        Chamados do painel oficial, somente leitura, separados do atendimento atual. Responder,
        fechar ou assumir não é possível aqui, e nenhuma mensagem é enviada ao cliente. Abrir as
        mensagens fica registrado na auditoria. Anexos, responsáveis e histórico de mudanças não
        foram recuperados.
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setTerm(search);
        }}
      >
        <div className="relative min-w-60 flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por assunto, nome ou e-mail"
            value={search}
            maxLength={120}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="rounded-md border border-border bg-background px-3 text-sm"
          aria-label="Situação do chamado"
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value as typeof status);
          }}
        >
          <option value="all">Todas</option>
          {Object.entries(LEGACY_TICKET_STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
      </form>
      {list.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Chamado</TableHead>
                <TableHead>Assunto</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Aberto em</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="text-right">Mensagens</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(list.data?.rows ?? []).map((t) => (
                <TableRow key={t.ticketNumber}>
                  <TableCell className="font-medium">#{t.ticketNumber}</TableCell>
                  <TableCell className="max-w-72 truncate">
                    <SupportPlainText text={t.subject} />
                  </TableCell>
                  <TableCell>{t.customerName || t.customerEmail || "—"}</TableCell>
                  <TableCell>{t.openedAtOriginal || "—"}</TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {LEGACY_TICKET_STATUS_LABEL[t.status] ?? t.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">{t.messageCount}</TableCell>
                  <TableCell>
                    <Button size="sm" variant="ghost" onClick={() => setDetail(t)}>
                      Ver
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {list.data && list.data.rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                    Nenhum registro encontrado.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {list.data && (
        <Pager page={page} total={list.data.total} size={list.data.pageSize} onPage={setPage} />
      )}
      <Dialog open={Boolean(detail)} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Chamado histórico #{detail?.ticketNumber}</DialogTitle>
          </DialogHeader>
          {detail && (
            <div className="space-y-3 text-sm">
              <p className="font-medium">
                <SupportPlainText text={detail.subject} />
              </p>
              <p className="text-xs text-muted-foreground">
                {detail.customerName || "—"} · {detail.customerEmail ?? "sem e-mail"} · aberto em{" "}
                {detail.openedAtOriginal || "—"} ·{" "}
                {LEGACY_TICKET_STATUS_LABEL[detail.status] ?? detail.status}
              </p>
              {messages.isLoading && <Skeleton className="h-24 w-full" />}
              {messages.error && (
                <p className="text-xs text-destructive">Não foi possível carregar as mensagens.</p>
              )}
              {messages.data && messages.data.messages.length === 0 && (
                <p className="text-muted-foreground">
                  Nenhuma mensagem recuperada para este chamado.
                </p>
              )}
              {(messages.data?.messages ?? []).map((m) => (
                <div
                  key={m.position}
                  className={
                    m.author === "Cliente"
                      ? "rounded-lg border border-border bg-surface p-3"
                      : "rounded-lg border border-brand/40 bg-brand/5 p-3"
                  }
                >
                  <p className="mb-1 text-xs text-muted-foreground">
                    {m.author} · {m.sentAtOriginal || "—"}
                  </p>
                  <p className="whitespace-pre-wrap break-words">
                    <SupportPlainText text={m.body} />
                  </p>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function LegacyWalletHistory() {
  const fetchList = useServerFn(listLegacyWalletMovements);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const list = useQuery({
    queryKey: ["legacy-wallet", page, term],
    queryFn: () => fetchList({ data: { page, search: term } }),
    retry: false,
  });
  if (list.error && isAccessDenied(list.error)) return null; // exclusivo do Super Admin
  if (list.error)
    return (
      <QueryErrorState
        error={list.error}
        what="o histórico da carteira"
        retrying={list.isRefetching}
        onRetry={() => void list.refetch()}
      />
    );
  return (
    <section className="mt-8 space-y-4" aria-label="Histórico recuperado da carteira">
      <div className="flex flex-wrap items-center gap-3">
        <History className="size-5 text-brand-light" />
        <h2 className="font-display text-xl font-semibold">Histórico recuperado — carteira</h2>
        <Badge variant="outline">{list.data?.total ?? "…"} lançamento(s)</Badge>
        <Badge variant="secondary">Soma real: {centsToBrl(list.data?.sumRealCents)}</Badge>
        <Badge variant="secondary">Soma promocional: {centsToBrl(list.data?.sumPromoCents)}</Badge>
      </div>
      <p className="rounded-md border border-border bg-surface p-3 text-xs leading-5 text-muted-foreground">
        Exportação oficial da carteira, somente leitura. <strong>Não é o saldo dos clientes</strong>
        : o arquivo não identifica o cliente, e só os lançamentos cuja descrição cita um pedido
        foram ligados a um comprador. Nenhum crédito, débito ou ajuste é feito a partir daqui.
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setTerm(search);
        }}
      >
        <div className="relative min-w-60 flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por descrição ou número do pedido"
            value={search}
            maxLength={120}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
      </form>
      {list.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead className="text-right">Valor real</TableHead>
                <TableHead className="text-right">Promocional</TableHead>
                <TableHead>Comprador</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(list.data?.rows ?? []).map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    {m.occurredAt ? new Date(m.occurredAt).toLocaleDateString("pt-BR") : "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {LEGACY_WALLET_ENTRY_LABEL[m.entryType] ?? m.entryType}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-72 truncate">{m.description || "—"}</TableCell>
                  <TableCell className="text-right">{centsToBrl(m.realCents)}</TableCell>
                  <TableCell className="text-right">{centsToBrl(m.promoCents)}</TableCell>
                  <TableCell>{m.linkedEmail ?? "Não vinculado"}</TableCell>
                </TableRow>
              ))}
              {list.data && list.data.rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Nenhum registro encontrado.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {list.data && (
        <Pager page={page} total={list.data.total} size={list.data.pageSize} onPage={setPage} />
      )}
    </section>
  );
}
