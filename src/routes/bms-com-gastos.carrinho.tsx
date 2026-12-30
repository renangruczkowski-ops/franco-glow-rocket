import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { useBmCart } from "@/lib/bm-cart";
import { previewBmCheckout } from "@/lib/bm-stock.functions";
import { formatBmPrice } from "@/lib/bm-stock";

export const Route = createFileRoute("/bms-com-gastos/carrinho")({
  head: () => ({
    meta: [
      { title: "Carrinho | BMs com Gastos | Franco Contingência" },
      { name: "description", content: "Revise os ativos escolhidos e finalize a compra." },
      { property: "og:title", content: "Carrinho | Franco Contingência" },
      { property: "og:description", content: "Revise e finalize sua compra de ativos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const cart = useBmCart();
  const navigate = useNavigate();
  const preview = useServerFn(previewBmCheckout);
  const ids = cart.lines.map((l) => l.id);
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState("");
  const check = useQuery({
    queryKey: ["bm-checkout-preview", ids, coupon],
    queryFn: () => preview({ data: { ids, coupon: coupon || undefined } }),
    enabled: ids.length > 0,
  });
  const couponRes = check.data?.coupon ?? null;
  const total = check.data?.totalCents ?? cart.totalCents;
  const availableIds = check.data
    ? check.data.lines.filter((l) => l.available).map((l) => l.id)
    : ids;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-5 py-6 lg:px-8">
        <Button asChild variant="ghost" size="sm" className="mb-4">
          <Link to="/bms-com-gastos">
            <ArrowLeft />
            Continuar comprando
          </Link>
        </Button>
        <h1 className="font-display text-2xl font-semibold">Carrinho</h1>
        {cart.lines.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-border bg-surface p-10 text-center">
            <p>Seu carrinho está vazio.</p>
            <Button asChild className="mt-5">
              <Link to="/bms-com-gastos">Ver ativos</Link>
            </Button>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_.6fr]">
            <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
              {cart.lines.map((l) => {
                const server = check.data?.lines.find((s) => s.id === l.id);
                return (
                  <li key={l.id} className="flex items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <Link
                        to="/bms-com-gastos/$slug"
                        params={{ slug: l.slug }}
                        className="line-clamp-2 text-sm font-medium hover:text-brand-light"
                      >
                        {l.title}
                      </Link>
                      {server && !server.available && (
                        <p className="text-xs text-destructive">
                          Indisponível (vendido ou removido)
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-sm font-semibold">
                      {formatBmPrice(server?.available ? server.priceCents : l.priceCents)}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remover ${l.title}`}
                      onClick={() => cart.remove(l.id)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <aside className="h-fit rounded-lg border border-border bg-surface p-5 lg:sticky lg:top-24">
              <h2 className="font-display text-lg font-semibold">Resumo</h2>
              <form
                className="mt-4 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setCoupon(code.trim().toUpperCase());
                }}
              >
                <Input
                  aria-label="Cupom de desconto"
                  placeholder="Cupom (ex.: FRANCO10)"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="uppercase"
                />
                <Button type="submit" variant="outline">
                  Aplicar
                </Button>
              </form>
              {couponRes &&
                (couponRes.ok ? (
                  <p className="mt-2 text-xs font-semibold text-success">
                    Cupom {couponRes.code} aplicado: {couponRes.label} OFF
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-destructive">{couponRes.reason}</p>
                ))}
              {check.data && check.data.discountCents > 0 && (
                <>
                  <p className="mt-4 flex justify-between text-sm text-muted-foreground">
                    <span>Subtotal</span>
                    <span>{formatBmPrice(check.data.subtotalCents)}</span>
                  </p>
                  <p className="mt-1 flex justify-between text-sm text-success">
                    <span>Desconto do cupom</span>
                    <span>-{formatBmPrice(check.data.discountCents)}</span>
                  </p>
                </>
              )}
              <p className="mt-4 flex justify-between border-t border-border pt-3 text-lg font-semibold">
                <span>Total</span>
                <span>{formatBmPrice(total)}</span>
              </p>
              <Button
                className="mt-5 h-11 w-full"
                disabled={availableIds.length === 0}
                onClick={() =>
                  void navigate({
                    to: "/bms-com-gastos/checkout",
                    search: {
                      itens: availableIds.join(","),
                      origem: "carrinho",
                      ...(couponRes?.ok ? { cupom: couponRes.code } : {}),
                    },
                  })
                }
              >
                Finalizar compra
              </Button>
              {check.data && !check.data.allAvailable && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Itens indisponíveis não seguem para o checkout.
                </p>
              )}
            </aside>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
