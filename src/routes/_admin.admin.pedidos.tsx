import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Download, Package } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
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
import { LegacyOrdersHistory } from "@/components/admin-legacy-history";
import { AdminOrderAsset } from "@/components/admin-order-asset";
import { QueryErrorState } from "@/components/query-state";
import {
  cancelOrder,
  changeOrderStatus,
  exportOrdersCsv,
  getOrderDetail,
  getPaymentStatusPanel,
  listOrdersPage,
  listProxyOrdersSummary,
  registerRefund,
} from "@/lib/admin-orders.functions";
import { STATE_LABEL as PROXY_STATE_LABEL } from "@/lib/proxy-fulfillment";
import { Link } from "@tanstack/react-router";

const title = "Pedidos | Admin Franco";
const description = "Administração de pedidos, pagamentos e entregas.";

export const Route = createFileRoute("/_admin/admin/pedidos")({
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
  validateSearch: (s: Record<string, unknown>): { pedido?: string | undefined } => ({
    pedido: typeof s["pedido"] === "string" ? (s["pedido"] as string) : undefined,
  }),
  component: OrdersPage,
});

const STATUSES = [
  "awaiting_payment",
  "paid",
  "processing",
  "awaiting_delivery",
  "delivered",
  "completed",
  "cancelled",
  "refunded",
  "charged_back",
  "fraudulent",
] as const;
const STATUS_LABEL: Record<string, string> = {
  awaiting_payment: "Aguardando pagamento",
  paid: "Pago",
  processing: "Processando",
  awaiting_delivery: "Aguardando entrega",
  delivered: "Entregue",
  completed: "Concluído",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
  charged_back: "Chargeback",
  fraudulent: "Fraude",
};
const PAYMENT_LABEL: Record<string, string> = {
  pending: "Pendente",
  confirmed: "Confirmado",
  failed: "Falhou",
  refunded: "Reembolsado",
  charged_back: "Chargeback",
};
const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const PAGE_SIZE = 20;

function OrdersPage() {
  const fetchOrders = useServerFn(listOrdersPage);
  const fetchDetail = useServerFn(getOrderDetail);
  const fetchPayments = useServerFn(getPaymentStatusPanel);
  const changeStatus = useServerFn(changeOrderStatus);
  const cancel = useServerFn(cancelOrder);
  const refund = useServerFn(registerRefund);
  const exportCsv = useServerFn(exportOrdersCsv);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [paymentStatus, setPaymentStatus] = useState("all");
  const [environment, setEnvironment] = useState<"all" | "production" | "sandbox">("production");
  const [page, setPage] = useState(1);
  const { pedido } = Route.useSearch();
  const [detailId, setDetailId] = useState<string | null>(pedido ?? null);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-orders-page", search, status, paymentStatus, environment, page],
    queryFn: () =>
      fetchOrders({
        data: { search, status, paymentStatus, environment, page, pageSize: PAGE_SIZE },
      }),
  });
  const payments = useQuery({ queryKey: ["admin-payment-panel"], queryFn: () => fetchPayments() });
  const fetchProxyOrders = useServerFn(listProxyOrdersSummary);
  const proxyOrders = useQuery({
    queryKey: ["admin-proxy-orders-summary"],
    queryFn: () => fetchProxyOrders({ data: { limit: 30 } }),
  });
  const detail = useQuery({
    queryKey: ["admin-order-detail", detailId],
    queryFn: () => fetchDetail({ data: { id: detailId! } }),
    enabled: Boolean(detailId),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-orders-page"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-order-detail"] });
  };
  const update = useMutation({
    mutationFn: (input: { id: string; status: (typeof STATUSES)[number] }) =>
      changeStatus({ data: input }),
    onSuccess: () => {
      toast.success("Pedido atualizado.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const doCancel = useMutation({
    mutationFn: (id: string) => cancel({ data: { id, reason: "Cancelamento manual pelo Admin" } }),
    onSuccess: (result) => {
      toast.success(`Pedido cancelado. ${result.released} unidade(s) liberada(s).`);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const doRefund = useMutation({
    mutationFn: (id: string) => refund({ data: { id, reason: "Reembolso registrado pelo Admin" } }),
    onSuccess: () => {
      toast.success("Reembolso registrado.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const download = useMutation({
    mutationFn: () => exportCsv({ data: { environment } }),
    onSuccess: (result) => {
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "pedidos-franco.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`${result.rows} pedido(s) exportado(s).`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <AdminSection
      eyebrow="Operação"
      title="Pedidos e entregas"
      description="Pedidos reais com linha do tempo, tentativas de pagamento e entregas. Valores são calculados apenas no servidor."
      icon={Package}
    >
      {isError && (
        <div className="mt-6">
          <QueryErrorState
            error={error}
            onRetry={() => void refetch()}
            retrying={isFetching}
            what="os pedidos"
          />
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Input
          className="w-full sm:w-56"
          placeholder="Buscar pelo número do pedido"
          value={search}
          onChange={(event) => reset(() => setSearch(event.target.value))}
        />
        <select
          aria-label="Situação"
          className="h-10 rounded-md border border-border bg-background px-3 text-sm"
          value={status}
          onChange={(event) => reset(() => setStatus(event.target.value))}
        >
          <option value="all">Todas as situações</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Pagamento"
          className="h-10 rounded-md border border-border bg-background px-3 text-sm"
          value={paymentStatus}
          onChange={(event) => reset(() => setPaymentStatus(event.target.value))}
        >
          <option value="all">Todos os pagamentos</option>
          {Object.entries(PAYMENT_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <div
          role="tablist"
          aria-label="Ambiente"
          className="inline-flex rounded-md border border-border bg-background p-1 text-sm"
        >
          {(
            [
              ["production", "Compras reais"],
              ["sandbox", "Testes (Sandbox)"],
              ["all", "Todas"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={environment === value}
              onClick={() => reset(() => setEnvironment(value))}
              className={`rounded px-3 py-1.5 ${environment === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <Button variant="outline" onClick={() => download.mutate()} disabled={download.isPending}>
          <Download className="mr-2 size-4" />
          Exportar CSV
        </Button>
        <span className="text-sm text-muted-foreground">{total} pedido(s)</span>
      </div>

      {isLoading ? (
        <Skeleton className="mt-6 h-80 w-full" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-border bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pedido</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Itens</TableHead>
                <TableHead className="hidden md:table-cell">O que recebeu</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Pagamento</TableHead>
                <TableHead>Ambiente</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.orders ?? []).map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="align-top">
                    <p className="font-medium">#{order.order_number}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(order.created_at).toLocaleString("pt-BR")}
                    </p>
                    <div className="mt-2 w-60 md:hidden">
                      <ReceivedCell
                        received={order.received}
                        paid={order.payment_status === "confirmed"}
                      />
                    </div>
                  </TableCell>
                  <TableCell>
                    <p className="text-sm">{order.customer}</p>
                    <p className="text-xs text-muted-foreground">{order.customerEmail}</p>
                  </TableCell>
                  <TableCell className="max-w-xs text-xs text-muted-foreground">
                    {order.items
                      .map(
                        (item) =>
                          `${item.quantity}x ${item.product_id != null ? `#${item.product_id} ` : ""}${item.product_name}`,
                      )
                      .join(", ") || "—"}
                  </TableCell>
                  <TableCell className="hidden min-w-56 max-w-sm md:table-cell">
                    <ReceivedCell
                      received={order.received}
                      paid={order.payment_status === "confirmed"}
                    />
                  </TableCell>
                  <TableCell>{brl(order.total_cents)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {order.payment_method ?? "—"} ·{" "}
                    {PAYMENT_LABEL[order.payment_status] ?? order.payment_status}
                  </TableCell>
                  <TableCell>
                    <Badge variant={order.environment === "production" ? "default" : "outline"}>
                      {order.environment === "production" ? "Produção" : "Sandbox"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <select
                      aria-label="Situação do pedido"
                      className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                      value={order.status}
                      onChange={(event) =>
                        update.mutate({
                          id: order.id,
                          status: event.target.value as (typeof STATUSES)[number],
                        })
                      }
                    >
                      {STATUSES.map((value) => (
                        <option key={value} value={value}>
                          {STATUS_LABEL[value]}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setDetailId(order.id)}>
                      Detalhes
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {(data?.orders.length ?? 0) === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    Nenhum pedido encontrado com esses filtros.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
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

      <div className="mt-8 rounded-lg border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">Compras de Proxy</p>
          <Link
            to="/admin/proxy"
            className="text-sm text-primary underline-offset-4 hover:underline"
          >
            Abrir Admin → Proxy
          </Link>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Visão geral somente-leitura. O gerenciamento completo (entrega, fornecedor, credenciais)
          fica em Admin → Proxy.
        </p>
        {proxyOrders.isLoading ? (
          <Skeleton className="mt-3 h-32 w-full" />
        ) : proxyOrders.isError ? (
          <div className="mt-3">
            <QueryErrorState
              error={proxyOrders.error}
              onRetry={() => void proxyOrders.refetch()}
              retrying={proxyOrders.isFetching}
              what="as compras de Proxy"
            />
          </div>
        ) : (proxyOrders.data?.orders.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhuma compra de Proxy até agora.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pedido</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Plano</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Gateway</TableHead>
                  <TableHead>Pagamento</TableHead>
                  <TableHead>Entrega</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(proxyOrders.data?.orders ?? []).map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <p className="font-medium">PX-{String(p.number).padStart(6, "0")}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(p.createdAt).toLocaleString("pt-BR")}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm">{p.customer}</p>
                      <p className="text-xs text-muted-foreground">{p.customerEmail}</p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {p.quantity}x {p.planName}
                    </TableCell>
                    <TableCell>{brl(p.totalCents)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {p.gateway ?? "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {p.paymentState
                        ? (PROXY_STATE_LABEL[p.paymentState as keyof typeof PROXY_STATE_LABEL] ??
                          p.paymentState)
                        : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          p.delivered
                            ? "default"
                            : p.deliveryStatus === "provisioning_failed"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {p.delivered
                          ? "Entregue"
                          : (PROXY_STATE_LABEL[p.paymentState as keyof typeof PROXY_STATE_LABEL] ??
                            p.deliveryStatus)}
                      </Badge>
                      {p.lastError && (
                        <p
                          className="mt-1 max-w-56 truncate text-xs text-destructive"
                          title={p.lastError}
                        >
                          {p.lastError}
                        </p>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <div className="mt-8 rounded-lg border border-border bg-surface p-4">
        <p className="text-sm font-medium">Meios de pagamento</p>
        {payments.isError ? (
          <div className="mt-3">
            <QueryErrorState
              error={payments.error}
              onRetry={() => void payments.refetch()}
              retrying={payments.isFetching}
              what="os meios de pagamento"
            />
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {(payments.data?.methods ?? []).map((method) => (
              <Badge key={method.id} variant={method.gateway_configured ? "default" : "outline"}>
                {method.name}:{" "}
                {method.gateway_configured
                  ? method.enabled
                    ? "Ativo"
                    : "Configurado, desativado"
                  : "Não configurado"}
              </Badge>
            ))}
            {(payments.data?.methods.length ?? 0) === 0 && (
              <span className="text-sm text-muted-foreground">
                Nenhum meio de pagamento cadastrado.
              </span>
            )}
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(detailId)}
        onOpenChange={(value) => {
          if (!value) setDetailId(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Pedido #{detail.data?.order.order_number ?? ""}</DialogTitle>
          </DialogHeader>
          {detail.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : detail.isError ? (
            <QueryErrorState
              error={detail.error}
              onRetry={() => void detail.refetch()}
              retrying={detail.isFetching}
              what="o detalhe do pedido"
            />
          ) : (
            detail.data && (
              <div className="space-y-5 text-sm">
                <div className="grid gap-1">
                  <p>
                    <span className="text-muted-foreground">Cliente:</span>{" "}
                    {detail.data.customer?.display_name || detail.data.customer?.username || "—"} ·{" "}
                    {detail.data.customer?.email ?? ""}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Situação:</span>{" "}
                    {STATUS_LABEL[detail.data.order.status] ?? detail.data.order.status} · Pagamento{" "}
                    {PAYMENT_LABEL[detail.data.order.payment_status] ??
                      detail.data.order.payment_status}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Total:</span>{" "}
                    {brl(detail.data.order.total_cents)} (
                    {detail.data.order.environment === "sandbox" ? "Sandbox" : "Produção"})
                  </p>
                </div>

                <div>
                  <p className="font-medium">Itens</p>
                  <ul className="mt-1 space-y-1 text-muted-foreground">
                    {detail.data.items.map((item) => {
                      const d = detail.data!.deliveries.find((x) => x.order_item_id === item.id);
                      return (
                        <li key={item.id} className="rounded-md border border-border p-3">
                          <p className="text-foreground">
                            {item.quantity}x {item.product_name} — {brl(item.total_cents)}
                          </p>
                          <p className="text-xs">
                            Produto no catálogo:{" "}
                            {item.product_id != null ? `#${item.product_id}` : "—"} · Entrega:{" "}
                            {d
                              ? `${d.status}${d.delivered_at ? ` em ${new Date(d.delivered_at).toLocaleString("pt-BR")}` : ""}`
                              : "não registrada"}
                          </p>
                          {d && (
                            <div className="mt-2">
                              <AdminOrderAsset
                                orderItemId={item.id}
                                productName={item.product_name}
                              />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div>
                  <p className="font-medium">Entregas</p>
                  {detail.data.deliveries.length === 0 ? (
                    <p className="text-muted-foreground">Nenhuma entrega registrada.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-muted-foreground">
                      {detail.data.deliveries.map((d) => (
                        <li key={d.id} className={d.incomplete ? "text-warning" : undefined}>
                          {d.status} ·{" "}
                          {d.delivered_at
                            ? new Date(d.delivered_at).toLocaleString("pt-BR")
                            : "sem data"}
                          {d.inventory_item_id
                            ? ` · unidade ${d.inventory_item_id.slice(0, 8)}…`
                            : " · unidade não identificada"}
                          {d.incomplete
                            ? " · ⚠ entrega concluída sem dados vinculados — conferir"
                            : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="font-medium">Tentativas de pagamento</p>
                  {detail.data.attempts.length === 0 ? (
                    <p className="text-muted-foreground">Nenhuma tentativa registrada.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-muted-foreground">
                      {detail.data.attempts.map((a) => (
                        <li key={a.id}>
                          {a.method} · {brl(a.amount_cents)} · {a.status}
                          {a.failure_reason ? ` · ${a.failure_reason}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="font-medium">Linha do tempo</p>
                  {detail.data.events.length === 0 ? (
                    <p className="text-muted-foreground">Sem acontecimentos registrados.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-muted-foreground">
                      {detail.data.events.map((e) => (
                        <li key={e.id}>
                          {new Date(e.created_at).toLocaleString("pt-BR")} · {e.event_type}{" "}
                          {e.from_status
                            ? `(${STATUS_LABEL[e.from_status] ?? e.from_status} → ${STATUS_LABEL[e.to_status ?? ""] ?? e.to_status})`
                            : ""}{" "}
                          {e.description ? `· ${e.description}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => doCancel.mutate(detail.data!.order.id)}
                    disabled={doCancel.isPending}
                  >
                    Cancelar pedido
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => doRefund.mutate(detail.data!.order.id)}
                    disabled={doRefund.isPending}
                  >
                    Registrar reembolso
                  </Button>
                </div>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
      <LegacyOrdersHistory />
    </AdminSection>
  );
}

type Received = {
  productName: string;
  quantity: number;
  status: string;
  deliveredAt: string | null;
  summary: {
    units: {
      id: string | null;
      name: string | null;
      replacement: boolean;
      replaces: string | null;
    }[];
    replacedAt: string | null;
    replacedCount: number;
  } | null;
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Resumo do que o cliente recebeu, sem abrir a conta dele: data, unidades (ID/nome) e trocas. Links ficam em Detalhes. */
function ReceivedCell({ received, paid }: { received: Received[]; paid: boolean }) {
  if (received.length === 0)
    return (
      <span className="text-xs text-muted-foreground">
        {paid ? "Pago · nada entregue ainda" : "Sem entrega · pagamento não confirmado"}
      </span>
    );
  return (
    <div className="space-y-2">
      {received.map((r, i) => (
        <div key={i} className="text-xs">
          {r.status !== "delivered" ? (
            <span className="text-muted-foreground">{r.quantity}x aguardando entrega</span>
          ) : (
            <>
              <p className="font-medium text-foreground">
                Entregue{r.deliveredAt ? ` em ${when(r.deliveredAt)}` : ""}
              </p>
              {r.summary ? (
                <ul className="mt-1 space-y-0.5">
                  {r.summary.units.slice(0, 6).map((u, k) => (
                    <li key={k} className="text-muted-foreground">
                      {u.id ? <code className="text-foreground">{u.id}</code> : `Unidade ${k + 1}`}
                      {u.name ? ` · ${u.name}` : ""}
                      {u.replacement && (
                        <Badge
                          variant="outline"
                          className="ml-1 border-success/60 px-1.5 py-0 text-[10px] text-success"
                        >
                          Reposição{u.replaces ? ` de ${u.replaces}` : ""}
                        </Badge>
                      )}
                    </li>
                  ))}
                  {r.summary.units.length > 6 && (
                    <li className="text-muted-foreground">
                      +{r.summary.units.length - 6} unidade(s) — ver em Detalhes
                    </li>
                  )}
                </ul>
              ) : (
                <p className="text-warning">Dados da entrega incompletos — conferir em Detalhes</p>
              )}
              {r.summary?.replacedAt && (
                <p className="mt-1 text-success">
                  {r.summary.replacedCount} trocada(s) em {when(r.summary.replacedAt)}
                </p>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
