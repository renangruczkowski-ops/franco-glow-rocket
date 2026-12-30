import { paymentLabel, orderStatusLabel } from "@/lib/order-labels";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, CalendarDays, CreditCard, Eye, Hash, Package, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { cn } from "@/lib/utils";
import { courtesyOf } from "@/lib/courtesy";
import { CourtesyBanner, GiftTag } from "@/components/courtesy-banner";

const money = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

export const Route = createFileRoute("/_dashboard/dashboard/pedidos/")({
  head: () => ({
    meta: [
      { title: "Meus pedidos | Franco Contingência" },
      { name: "description", content: "Acompanhe pagamentos e entregas." },
      { property: "og:title", content: "Meus pedidos | Franco Contingência" },
      { property: "og:description", content: "Histórico de pedidos da sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OrdersPage,
});

type Tone = "success" | "warning" | "danger" | "primary" | "muted";
const toneOf = (s: string): Tone =>
  ["delivered", "completed", "confirmed"].includes(s)
    ? "success"
    : ["awaiting_payment", "pending", "awaiting", "awaiting_delivery"].includes(s)
      ? "warning"
      : ["paid", "processing"].includes(s)
        ? "primary"
        : ["failed", "charged_back", "expired"].includes(s)
          ? "danger"
          : "muted";
const TONE: Record<Tone, string> = {
  success: "border-success/40 bg-success/10 text-success",
  warning: "border-warning/40 bg-warning/10 text-warning",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
  primary: "border-primary/40 bg-primary/10 text-accent-foreground",
  muted: "border-border bg-muted text-muted-foreground",
};
const BAR: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  primary: "bg-primary",
  muted: "bg-border",
};

function StatusPill({ status, label }: { status: string; label: string }) {
  const t = toneOf(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold sm:gap-1.5 sm:px-2.5 sm:text-xs",
        TONE[t],
      )}
    >
      <span className={cn("size-1.5 shrink-0 rounded-full", BAR[t])} />
      {label}
    </span>
  );
}

const FILTERS: [string, string][] = [
  ["all", "Todos"],
  ["awaiting_payment", "Aguardando pagamento"],
  ["paid", "Pago"],
  ["processing", "Processando"],
  ["awaiting_delivery", "Aguardando entrega"],
  ["delivered", "Entregue"],
  ["cancelled", "Cancelado"],
  ["refunded", "Reembolsado"],
  ["charged_back", "Estornado"],
];

function OrdersPage() {
  const { data, isLoading } = useCustomerPortal();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const itemsOf = (id: string) => (data?.items ?? []).filter((i) => i.order_id === id);
  const orders = useMemo(
    () =>
      (data?.orders ?? []).filter(
        (o) =>
          (status === "all" || o.status === status) &&
          String(o.order_number).includes(query.trim()),
      ),
    [data, query, status],
  );

  if (isLoading)
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Carregando pedidos">
        <Skeleton className="h-16" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-44 rounded-xl" />
        ))}
      </div>
    );

  return (
    <>
      <DashboardPageHeader
        title="Minhas compras"
        description="Consulte o pagamento, processamento e entrega dos seus pedidos."
      />
      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar número do pedido"
            className="pl-9"
            aria-label="Buscar número do pedido"
          />
        </div>
        <select
          aria-label="Filtrar por situação"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm transition-colors hover:border-primary/60 focus:border-primary focus:outline-none"
        >
          {FILTERS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <span className="text-sm text-muted-foreground md:pl-2">{orders.length} pedido(s)</span>
      </div>

      {orders.length === 0 ? (
        <DashboardEmpty
          title="Nenhum pedido encontrado"
          description="Quando você concluir uma compra, ela aparecerá aqui com os dados reais."
        />
      ) : (
        <ul className="grid gap-3 sm:gap-4">
          {orders.map((order, idx) => {
            const its = itemsOf(order.id);
            const tone = toneOf(order.status);
            const gift = courtesyOf(order.benefit_snapshot);
            return (
              <li
                key={order.id}
                data-gift={gift ? "true" : undefined}
                className={cn(
                  gift && "gift-card",
                  "order-card group relative overflow-hidden rounded-xl border border-border bg-surface shadow-sm transition-all duration-200 hover:border-primary/50 hover:shadow-md motion-reduce:transition-none",
                )}
                style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}
              >
                <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", BAR[tone])} />
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5 pl-5 sm:gap-3 sm:px-5 sm:py-4 sm:pl-6">
                  <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-accent-foreground sm:size-10">
                      <Hash className="size-4 sm:size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate text-sm font-bold leading-tight sm:text-base">
                        Pedido #{order.order_number}
                        {gift && <GiftTag />}
                      </p>
                      <p className="flex items-center gap-1 text-[11px] text-muted-foreground sm:text-xs">
                        <CalendarDays className="size-3.5 shrink-0" />
                        {new Date(order.created_at).toLocaleDateString("pt-BR")}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <StatusPill status={order.status} label={orderStatusLabel(order.status)} />
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <CreditCard className="size-3.5" />
                      Pagamento:
                    </span>
                    <StatusPill
                      status={order.payment_status}
                      label={paymentLabel(order.payment_status)}
                    />
                  </div>
                </div>

                {gift && (
                  <div className="px-3 pt-3 pl-5 sm:px-5 sm:pl-6">
                    <CourtesyBanner info={gift} compact />
                  </div>
                )}
                <div className="space-y-1.5 px-3 py-2 pl-5 sm:space-y-2 sm:px-5 sm:py-4 sm:pl-6">
                  {its.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Nenhum item listado neste pedido.
                    </p>
                  )}
                  {its.map((it) => (
                    <div
                      key={it.id}
                      className="flex items-center gap-2 rounded-lg border border-border bg-background/60 p-2 transition-colors hover:bg-surface-hover sm:gap-3 sm:p-3"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground sm:size-10">
                        <Package className="size-4 sm:size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-sm font-semibold leading-tight sm:text-base"
                          title={it.product_name}
                        >
                          {it.product_name}
                        </p>
                        <p className="text-[11px] leading-tight text-muted-foreground sm:text-xs">
                          Quantidade:{" "}
                          <span className="font-semibold text-foreground">{it.quantity}</span>
                        </p>
                      </div>
                      <Button
                        asChild
                        size="sm"
                        className="shrink-0 px-2.5 text-xs transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.97] motion-reduce:transform-none sm:px-4 sm:text-sm"
                      >
                        <Link
                          to="/dashboard/compras/$orderId/$itemId"
                          params={{ orderId: order.id, itemId: it.id }}
                        >
                          <Eye className="size-3.5 sm:size-4" />
                          Ver produto
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/40 px-3 py-2 pl-5 sm:gap-3 sm:px-5 sm:py-3 sm:pl-6">
                  {gift ? (
                    <p className="text-xs text-muted-foreground sm:text-sm">
                      Valor do pedido{" "}
                      <span className="ml-1 text-base font-bold text-foreground sm:text-lg">
                        Grátis
                      </span>
                      <span className="ml-1.5">· brinde, sem cobrança</span>
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground sm:text-sm">
                      Valor do pedido{" "}
                      <span className="ml-1 text-base font-bold text-foreground sm:text-lg">
                        {money(order.total_cents)}
                      </span>
                    </p>
                  )}
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="transition-all active:scale-[0.97] motion-reduce:transform-none"
                  >
                    <Link to="/dashboard/pedidos/$id" params={{ id: order.id }}>
                      Detalhes do pedido
                      <ArrowRight className="transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none" />
                    </Link>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
