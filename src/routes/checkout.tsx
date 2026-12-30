import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, LockKeyhole } from "lucide-react";
import { payCheckoutWallet } from "@/lib/wallet-checkout.functions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { SiteHeader } from "@/components/site-header";
import { useAuth } from "@/lib/auth-context";
import { useCart } from "@/lib/cart-context";
import { prepareCheckout } from "@/lib/dashboard.functions";
import { PixPayment } from "@/components/pix-payment";
import { BinanceCheckout, useBinanceInfo } from "@/components/binance-pay";
import { QaTestPay } from "@/components/qa-test-pay";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { trackEvent } from "@/lib/analytics";

const money = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);
export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Finalizar compra | Franco Contingência" },
      { name: "description", content: "Confira seu pedido e escolha uma forma de pagamento." },
      { property: "og:title", content: "Finalizar compra | Franco Contingência" },
      { property: "og:description", content: "Checkout seguro da Franco Contingência." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CheckoutPage,
});
function CheckoutPage() {
  const { user, loading } = useAuth();
  const { cart } = useCart();
  const { data: portal } = useCustomerPortal(Boolean(user));
  const navigate = useNavigate();
  const prepare = useServerFn(prepareCheckout);
  const [checkoutKey] = useState(() => crypto.randomUUID());
  const startedRef = useRef(false);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof prepare>> | null>(null);
  const [useWallet, setUseWallet] = useState(false);
  const [coupon, setCoupon] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [method, setMethod] = useState<"pix" | "wallet" | "binance_pay">("pix");
  const { data: binanceInfo } = useBinanceInfo(Boolean(user));
  const [binanceKey] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/login", replace: true });
  }, [loading, user, navigate]);
  useEffect(() => {
    if (!user || cart.length === 0) return;
    void prepare({
      data: {
        items: cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
        couponCode: appliedCoupon || undefined,
      },
    }).then((result) => {
      setSummary(result);
      if (!startedRef.current) {
        startedRef.current = true;
        trackEvent("checkout_start", { metadata: { items: cart.length } });
      }
    });
  }, [user, cart, prepare, appliedCoupon]);
  if (loading || !user)
    return (
      <div className="min-h-screen bg-background p-6">
        <Skeleton className="mx-auto h-[70vh] max-w-5xl" />
      </div>
    );
  const walletBalance =
    (portal?.metrics.walletRealCents ?? 0) + (portal?.metrics.walletPromoCents ?? 0);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-5 py-10">
        <Button asChild variant="ghost" className="mb-6">
          <Link
            to="/loja"
            search={{ categoria: "", q: "", ordem: "vendas", estoque: false, pagina: 1 }}
          >
            <ArrowLeft />
            Continuar comprando
          </Link>
        </Button>
        <div className="mb-8">
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">Finalizar compra</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Valores, disponibilidade e benefícios são validados novamente pelo servidor.
          </p>
        </div>
        {cart.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-10 text-center">
            <p>Seu carrinho está vazio.</p>
          </div>
        ) : !summary ? (
          <Skeleton className="h-96" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.3fr_.7fr]">
            <section className="space-y-6">
              <div className="rounded-lg border border-border bg-surface p-6">
                <h2 className="font-display text-xl font-semibold">Resumo</h2>
                <div className="mt-4 divide-y divide-border">
                  {summary.lines.map((line) => (
                    <div key={line.productId} className="flex justify-between gap-4 py-4">
                      <div>
                        <p className="font-medium">{line.name}</p>
                        <p className="text-sm text-muted-foreground">
                          Quantidade: {line.quantity}
                          {!line.available && " · Indisponível"}
                        </p>
                      </div>
                      <p className="font-semibold">{money(line.totalCents)}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-surface p-6">
                <h2 className="font-display text-xl font-semibold">Cupom e carteira</h2>
                <div className="mt-5 flex gap-2">
                  <Input
                    value={coupon}
                    onChange={(e) => setCoupon(e.target.value)}
                    placeholder="Inserir cupom"
                  />
                  <Button
                    variant="outline"
                    disabled={!coupon.trim()}
                    onClick={() => setAppliedCoupon(coupon.trim().toUpperCase())}
                  >
                    Aplicar
                  </Button>
                </div>
                {appliedCoupon && summary.couponError && (
                  <p className="mt-2 text-sm text-destructive" role="alert">
                    {summary.couponError}
                  </p>
                )}
                {appliedCoupon &&
                  !summary.couponError &&
                  summary.couponMatched &&
                  summary.benefitApplied === "supplier" && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Seu desconto de fornecedor é maior; os benefícios não se acumulam.
                    </p>
                  )}
                <div className="mt-5 flex items-center gap-3">
                  <Checkbox
                    id="wallet-use"
                    checked={useWallet}
                    onCheckedChange={(value) => setUseWallet(value === true)}
                    disabled={walletBalance <= 0}
                  />
                  <Label htmlFor="wallet-use">Usar saldo disponível ({money(walletBalance)})</Label>
                </div>
              </div>
            </section>
            <aside className="rounded-lg border border-border bg-surface p-6 lg:sticky lg:top-24 lg:self-start">
              <h2 className="font-display text-xl font-semibold">Pagamento</h2>
              <div className="mt-5 space-y-2" role="radiogroup" aria-label="Forma de pagamento">
                {summary.payments
                  .filter(
                    (p) => p.code === "pix" || p.code === "wallet" || p.code === "binance_pay",
                  )
                  .map((payment) => {
                    const belowMin =
                      payment.code === "pix" &&
                      summary.pixMinCents != null &&
                      summary.totalCents > 0 &&
                      summary.totalCents < summary.pixMinCents;
                    const unavailable =
                      payment.code === "wallet"
                        ? !summary.walletPayAllowed
                        : payment.code === "binance_pay"
                          ? !binanceInfo?.ready
                          : belowMin || !(payment.enabled && summary.pixReady);
                    const selected = method === payment.code;
                    return (
                      <Button
                        key={payment.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        variant={selected ? "default" : "outline"}
                        className="h-auto w-full justify-between py-3"
                        disabled={unavailable}
                        onClick={() => setMethod(payment.code as "pix" | "wallet" | "binance_pay")}
                      >
                        <span>
                          {payment.code === "binance_pay" ? "Binance (USDT)" : payment.name}
                        </span>
                        <span className="text-xs opacity-75">
                          {payment.code === "wallet"
                            ? !summary.walletPayAllowed
                              ? "Indisponível"
                              : walletBalance <= 0
                                ? "Saldo insuficiente"
                                : money(walletBalance)
                            : belowMin
                              ? "Mínimo R$ 5,00"
                              : unavailable
                                ? "Indisponível"
                                : "Disponível"}
                        </span>
                      </Button>
                    );
                  })}
              </div>
              {summary.pixMinCents != null &&
                summary.totalCents > 0 &&
                summary.totalCents < summary.pixMinCents && (
                  <p className="mt-2 text-sm text-destructive" role="alert">
                    O valor mínimo para pagamento por PIX é R$ 5,00.
                  </p>
                )}
              <div className="mt-6 space-y-2 border-t border-border pt-5 text-sm">
                <p className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{money(summary.subtotalCents)}</span>
                </p>
                <p className="flex justify-between">
                  <span className="text-muted-foreground">
                    {summary.benefitLabel ?? "Desconto"}
                  </span>
                  <span className={summary.discountCents > 0 ? "text-success" : ""}>
                    {summary.discountCents > 0 ? `-${money(summary.discountCents)}` : money(0)}
                  </span>
                </p>
                <p className="flex justify-between">
                  <span className="text-muted-foreground">Saldo utilizado</span>
                  <span>{money(0)}</span>
                </p>
                <p className="flex justify-between border-t border-border pt-3 text-lg font-semibold">
                  <span>Total</span>
                  <span>{money(summary.totalCents)}</span>
                </p>
              </div>
              {method === "wallet" ? (
                <WalletPay
                  allowed={summary.walletPayAllowed}
                  ready={summary.ready}
                  balance={walletBalance}
                  total={summary.totalCents}
                  couponCode={summary.couponError ? undefined : appliedCoupon}
                  idempotencyKey={checkoutKey}
                  items={cart.map((line) => ({
                    productId: line.product.id,
                    quantity: line.quantity,
                  }))}
                />
              ) : method === "binance_pay" ? (
                summary.ready ? (
                  <BinanceCheckout
                    couponCode={summary.couponError ? undefined : appliedCoupon}
                    idempotencyKey={binanceKey}
                    totalCents={summary.totalCents}
                    items={cart.map((line) => ({
                      productId: line.product.id,
                      quantity: line.quantity,
                    }))}
                  />
                ) : (
                  <Button className="mt-6 h-12 w-full" disabled>
                    <LockKeyhole />
                    Pagamento indisponível
                  </Button>
                )
              ) : summary.pixReady &&
                summary.ready &&
                !(
                  summary.pixMinCents != null &&
                  summary.totalCents > 0 &&
                  summary.totalCents < summary.pixMinCents
                ) ? (
                <PixPayment
                  couponCode={summary.couponError ? undefined : appliedCoupon}
                  idempotencyKey={checkoutKey}
                  items={cart.map((line) => ({
                    productId: line.product.id,
                    quantity: line.quantity,
                  }))}
                />
              ) : (
                <Button className="mt-6 h-12 w-full" disabled>
                  <LockKeyhole />
                  Pagamento indisponível
                </Button>
              )}
              <QaTestPay />
              <p className="mt-3 text-center text-xs text-muted-foreground">
                O pagamento só é confirmado depois de conferido no banco pelo servidor.
              </p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
function WalletPay({
  allowed,
  ready,
  balance,
  total,
  couponCode,
  idempotencyKey,
  items,
}: {
  allowed: boolean;
  ready: boolean;
  balance: number;
  total: number;
  couponCode?: string | undefined;
  idempotencyKey: string;
  items: Array<{ productId: number; quantity: number }>;
}) {
  const pay = useServerFn(payCheckoutWallet);
  const navigate = useNavigate();
  const { cart, remove } = useCart();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const short = balance < total;
  if (!allowed)
    return (
      <div className="mt-6 space-y-2">
        <Button className="h-12 w-full" disabled>
          <LockKeyhole />
          Pagamento com saldo indisponível
        </Button>
        <p className="text-center text-xs text-muted-foreground">Use o PIX para concluir agora.</p>
      </div>
    );
  return (
    <div className="mt-6 space-y-2">
      <Button
        className="h-12 w-full"
        disabled={busy || short || !ready}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            const r = await pay({ data: { idempotencyKey, items, couponCode } });
            cart.forEach((l) => remove(l.product.id));
            void navigate({ to: "/dashboard/pedidos/$id", params: { id: r.orderId } });
          } catch (e) {
            setErr(e instanceof Error ? e.message : "Não foi possível pagar com o saldo.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 className="animate-spin" /> : <LockKeyhole />}
        {short ? "Saldo insuficiente" : `Pagar ${money(total)} com saldo`}
      </Button>
      {short && (
        <p className="text-center text-xs text-muted-foreground">
          Seu saldo é {money(balance)} e o pedido custa {money(total)}.
        </p>
      )}
      {err && (
        <p className="text-center text-sm text-destructive" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}
