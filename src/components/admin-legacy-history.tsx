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
  listLegacyCustomers,
  listLegacyOrders,
} from "@/lib/admin-legacy-history.functions";
import {
  LEGACY_CUSTOMER_STATUS_LABEL,
  LEGACY_ORDER_STATUS_LABEL,
  centsToBrl,
  type LegacyCustomerRow,
  type LegacyOrderRow,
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
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
