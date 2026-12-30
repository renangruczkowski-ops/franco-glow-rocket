import { useLocation, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Minus, ShoppingBag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCart } from "@/lib/cart-context";
import { useAuth } from "@/lib/auth-context";
import { useBmCart } from "@/lib/bm-cart";
import { formatPrice } from "@/lib/catalog";
import {
  isMadeToOrder,
  quantityUnitPriceClient,
  shouldHideMtoLabel,
} from "@/lib/quantity-discounts";

export function CartSheet() {
  const { cart, total, open, setOpen, add, remove, setQuantity } = useCart();
  const bmCart = useBmCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  function checkout() {
    if (!user) {
      setOpen(false);
      void navigate({ to: "/cadastro" });
      return;
    }
    setOpen(false);
    void navigate({ to: "/checkout" });
  }

  // O ambiente administrativo não exibe elementos de loja.
  if (location.pathname.startsWith("/admin")) return null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {/* z-[70]: o painel (e seu fundo escuro) fica acima do aviso de analytics (z-[60]). */}
      <SheetContent
        overlayClassName="z-[70]"
        className="z-[70] flex h-full w-[88vw] max-w-md flex-col gap-0 p-0 sm:max-w-md"
      >
        <SheetHeader className="shrink-0 border-b border-border px-6 pb-4 pt-6">
          <SheetTitle>Seu carrinho</SheetTitle>
          <SheetDescription>Você pode montar o pedido sem entrar.</SheetDescription>
        </SheetHeader>
        {/* Só a lista de itens rola: o rodapé com total e "Finalizar compra" fica sempre à vista. */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-6 py-5">
          {cart.length === 0 && bmCart.lines.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              <ShoppingBag className="mx-auto mb-3 size-8" />
              <p>Seu carrinho está vazio.</p>
            </div>
          ) : (
            cart.map((line) => (
              <div key={line.product.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="text-xs text-brand-light">{line.product.platform}</p>
                    <p className="mt-1 text-sm font-semibold">{line.product.name}</p>
                    {/* eslint-disable-next-line no-constant-binary-expression -- aviso "sob encomenda" desligado de proposito */}
                    {false && isMadeToOrder(line.product.id) && (
                      <p className="mt-1 text-[11px] font-medium text-warning">
                        {shouldHideMtoLabel(line.product.id)
                          ? "Retirada no atendimento"
                          : "Sob encomenda · retirada no atendimento"}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remover produto"
                    onClick={() => remove(line.product.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Diminuir quantidade"
                      onClick={() => setQuantity(line.product.id, line.quantity - 1)}
                    >
                      <Minus />
                    </Button>
                    <span className="w-6 text-center text-sm">{line.quantity}</span>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Aumentar quantidade"
                      onClick={() => add(line.product)}
                    >
                      +
                    </Button>
                  </div>
                  <p className="font-semibold">
                    {formatPrice(
                      quantityUnitPriceClient(line.product.id, line.quantity, line.product.price) *
                        line.quantity,
                    )}
                  </p>
                </div>
              </div>
            ))
          )}
          {bmCart.lines.map((line) => (
            <div key={line.id} className="rounded-lg border border-border bg-surface p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-brand-light">BMS com Gastos</p>
                  <p className="mt-1 break-words text-sm font-semibold">{line.title}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover ${line.title}`}
                  onClick={() => bmCart.remove(line.id)}
                >
                  <Trash2 />
                </Button>
              </div>
              <p className="mt-3 text-right font-semibold">{formatPrice(line.priceCents / 100)}</p>
            </div>
          ))}
        </div>
        <div className="shrink-0 border-t border-border bg-background px-6 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Total</span>
            <strong className="text-xl">{formatPrice(total + bmCart.totalCents / 100)}</strong>
          </div>
          {cart.length > 0 && (
            <Button className="h-12 w-full" onClick={checkout}>
              {bmCart.lines.length > 0 ? "Finalizar produtos da loja" : "Finalizar compra"}
              <ArrowRight />
            </Button>
          )}
          {bmCart.lines.length > 0 && (
            <Button
              className="mt-2 h-12 w-full"
              onClick={() => {
                setOpen(false);
                void navigate({
                  to: "/bms-com-gastos/checkout",
                  search: { itens: bmCart.lines.map((line) => line.id).join(",") },
                });
              }}
            >
              {cart.length > 0 ? "Finalizar BMS" : "Finalizar compra"}
              <ArrowRight />
            </Button>
          )}
          {!user && cart.length > 0 && (
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Você criará sua conta antes de pagar.
            </p>
          )}
          <Button variant="ghost" className="mt-2 h-11 w-full" onClick={() => setOpen(false)}>
            Continuar comprando
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
