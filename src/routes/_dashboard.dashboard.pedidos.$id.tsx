import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { findProduct } from "@/lib/catalog";
import { useStorefront } from "@/lib/storefront";
import { useCart } from "@/lib/cart-context";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { getMyOrderDeliveries } from "@/lib/order-delivery.functions";
import { paymentLabel, orderStatusLabel } from "@/lib/order-labels";
import { isMadeToOrder } from "@/lib/quantity-discounts";
import { platformLinks } from "@/lib/platform-links";
import { courtesyOf } from "@/lib/courtesy";
import { CourtesyBanner } from "@/components/courtesy-banner";
const money = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);
export const Route = createFileRoute("/_dashboard/dashboard/pedidos/$id")({
  head: () => ({
    meta: [
      { title: "Detalhes do pedido | Franco Contingência" },
      { name: "description", content: "Detalhes privados do seu pedido." },
      { property: "og:title", content: "Detalhes do pedido | Franco Contingência" },
      { property: "og:description", content: "Acompanhe os detalhes do seu pedido." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OrderDetail,
});
function OrderDetail() {
  const { id } = Route.useParams();
  const { data, isLoading } = useCustomerPortal();
  const catalog = useStorefront();
  const { add } = useCart();
  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;
  const order = data.orders.find((item) => item.id === id);
  if (!order)
    return (
      <DashboardEmpty
        title="Pedido não encontrado"
        description="Este pedido não existe ou não pertence à sua conta."
      />
    );
  const items = data.items.filter((item) => item.order_id === id);
  const gift = courtesyOf(order.benefit_snapshot);
  const needsSupport = !["delivered", "completed", "cancelled", "refunded"].includes(order.status);
  const mtoItems = needsSupport
    ? items.filter((item) => item.product_id != null && isMadeToOrder(item.product_id))
    : [];
  const timeline = ["Pedido criado", "Pagamento confirmado", "Processando", "Entrega", "Concluído"];
  const done =
    order.status === "completed"
      ? 5
      : order.status === "delivered"
        ? 4
        : order.status === "awaiting_delivery"
          ? 3
          : order.status === "processing"
            ? 2
            : order.payment_status === "confirmed"
              ? 1
              : 0;
  function reorder(productId: number | null) {
    if (!productId) return;
    const product = findProduct(catalog.data?.products ?? [], productId);
    if (!product || (product.stock <= 0 && !isMadeToOrder(product.id))) {
      toast.error("Produto indisponível no momento.");
      return;
    }
    add(product);
  }
  return (
    <>
      <DashboardPageHeader
        title={`Pedido #${order.order_number}`}
        description={`Criado em ${new Date(order.created_at).toLocaleString("pt-BR")} · Pagamento: ${paymentLabel(order.payment_status)} · Status: ${orderStatusLabel(order.status)} · ${gift ? "Brinde · Grátis" : money(order.total_cents)}`}
      />
      {gift && <CourtesyBanner info={gift} className="mb-6" />}{" "}
      {mtoItems.length > 0 && (
        <section className="mb-6 rounded-lg border border-warning/40 bg-warning/10 p-5">
          <h2 className="font-display text-lg font-semibold text-warning">
            Retirada no atendimento
          </h2>
          <p className="mt-2 text-sm leading-6">
            Este pedido tem produto(s) vendido(s) sob encomenda. Depois do pagamento confirmado,
            chame a equipe no{" "}
            <a
              className="font-semibold underline"
              href={platformLinks.whatsapp}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>{" "}
            informando o código do pedido <strong>#{order.order_number}</strong> para combinar a
            retirada.
          </p>
        </section>
      )}
      <DeliveredAssets orderId={order.id} />
      <div className="grid gap-6 xl:grid-cols-[1.35fr_.65fr]">
        <section className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-xl font-semibold">Produtos</h2>
          <div className="mt-4 divide-y divide-border">
            {items.map((item) => (
              <div key={item.id} className="flex flex-col justify-between gap-3 py-4 sm:flex-row">
                <div>
                  <p className="font-medium">{item.product_name}</p>
                  <p className="text-sm text-muted-foreground">Quantidade: {item.quantity}</p>
                </div>
                <div className="sm:text-right">
                  <p className="font-semibold">{money(item.total_cents)}</p>
                  {["delivered", "completed"].includes(order.status) && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => reorder(item.product_id)}
                    >
                      Comprar novamente
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 space-y-2 border-t border-border pt-5 text-sm">
            <p className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{money(order.subtotal_cents)}</span>
            </p>
            <p className="flex justify-between">
              <span className="text-muted-foreground">Desconto</span>
              <span>- {money(order.discount_cents)}</span>
            </p>
            <p className="flex justify-between">
              <span className="text-muted-foreground">Saldo utilizado</span>
              <span>- {money(order.wallet_real_used_cents + order.wallet_promo_used_cents)}</span>
            </p>
            <p className="flex justify-between border-t border-border pt-3 text-base font-semibold">
              <span>Total</span>
              <span>{money(order.total_cents)}</span>
            </p>
          </div>
        </section>
        <section className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-xl font-semibold">Acompanhamento</h2>
          <div className="mt-5 space-y-0">
            {timeline.map((label, index) => (
              <div key={label} className="flex gap-3">
                <div className="flex flex-col items-center">
                  {index < done ? (
                    <CheckCircle2 className="size-5 text-success" />
                  ) : (
                    <Circle className="size-5 text-muted-foreground" />
                  )}
                  {index < timeline.length - 1 && <div className="h-8 w-px bg-border" />}
                </div>
                <p
                  className={index < done ? "text-sm font-medium" : "text-sm text-muted-foreground"}
                >
                  {label}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-6 border-t border-border pt-5 text-sm">
            <p className="text-muted-foreground">Forma de pagamento</p>
            <p className="mt-1 font-medium">{order.payment_method ?? "Não definida"}</p>
          </div>
        </section>
      </div>
    </>
  );
}
function DeliveredAssets({ orderId }: { orderId: string }) {
  const fn = useServerFn(getMyOrderDeliveries);
  const q = useQuery({
    queryKey: ["order-deliveries", orderId],
    queryFn: () => fn({ data: { orderId } }),
  });
  const [shown, setShown] = useState<Record<string, boolean>>({});
  if (q.isLoading) return <Skeleton className="mb-6 h-24" />;
  if (q.isError)
    return (
      <p className="mb-6 text-sm text-destructive">Não foi possível carregar a entrega agora.</p>
    );
  const items = q.data?.items ?? [];
  if (!items.length) return null;
  return (
    <section className="mb-6 rounded-lg border border-border bg-surface p-6">
      <h2 className="font-display text-xl font-semibold">
        {items.every((it) => it.status === "delivered") ? "Ativo entregue" : "Entrega pendente"}
      </h2>
      <div className="mt-4 space-y-4">
        {items.map((it) => {
          return (
            <div key={it.id} className="rounded-md border border-border p-4">
              <p className="font-medium">{it.productName}</p>
              <p className="text-sm text-muted-foreground">
                Entrega: {orderStatusLabel(it.status)}
                {it.deliveredAt ? ` em ${new Date(it.deliveredAt).toLocaleString("pt-BR")}` : ""}
              </p>
              {it.value ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" asChild>
                    <Link
                      to="/dashboard/compras/$orderId/$itemId"
                      params={{ orderId, itemId: it.orderItemId }}
                    >
                      Ver dados do ativo
                    </Link>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (!it.value) return;
                      navigator.clipboard.writeText(it.value);
                      toast.success("Dados copiados.");
                    }}
                  >
                    Copiar tudo
                  </Button>
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  Pagamento confirmado. O conteúdo da entrega está pendente de conferência.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
