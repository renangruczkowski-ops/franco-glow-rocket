import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { Check, CheckCircle2, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { handleIdentityRequired } from "@/lib/identity-redirect";
import {
  createWalletTopupBinance,
  getBinanceInfo,
  refreshBinanceCharge,
  startCheckoutBinance,
} from "@/lib/binance.functions";

type Charge = {
  checkoutUrl: string | null;
  qrcodeLink: string | null;
  qrContent: string | null;
  usdt: string;
  expiresAt: string | null;
};
type Items = Array<{ productId: number; quantity: number }>;
const PAID = ["paid", "delivered", "completed", "awaiting_delivery", "processing"];

/** Só para exibir: o servidor recalcula o valor em USDT com a mesma regra (arredonda para cima). */
export function usdtPreview(brlCents: number, rate: number) {
  return (Math.ceil((brlCents / 100 / rate) * 100) / 100).toFixed(2);
}

export function useBinanceInfo(enabled = true) {
  const info = useServerFn(getBinanceInfo);
  return useQuery({
    queryKey: ["binance-info"],
    queryFn: () => info(),
    enabled,
    staleTime: 60_000,
  });
}

function ChargeView({
  charge,
  busy,
  onCheck,
}: {
  charge: Charge;
  busy: boolean;
  onCheck: () => void;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <p className="text-center text-sm font-medium">
        Pague <span className="font-semibold">{charge.usdt} USDT</span> pelo app da Binance
      </p>
      {charge.qrContent ? (
        <div className="mx-auto w-fit rounded-md bg-card p-3">
          <QRCodeSVG
            value={charge.qrContent}
            size={180}
            bgColor="transparent"
            fgColor="currentColor"
            className="text-foreground"
            aria-label="QR Code Binance Pay"
          />
        </div>
      ) : charge.qrcodeLink ? (
        <img
          src={charge.qrcodeLink}
          alt="QR Code Binance Pay"
          className="mx-auto size-48 rounded-md bg-card p-2"
        />
      ) : null}
      {charge.checkoutUrl && (
        <Button asChild variant="outline" className="w-full">
          <a href={charge.checkoutUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink />
            Abrir na Binance
          </a>
        </Button>
      )}
      {charge.expiresAt && (
        <p className="text-center text-xs text-muted-foreground">
          Válido até {new Date(charge.expiresAt).toLocaleTimeString("pt-BR")}
        </p>
      )}
      <Button className="w-full" variant="secondary" onClick={onCheck} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}Já paguei, verificar
      </Button>
    </div>
  );
}

/** Checkout: cria o pedido + cobrança Binance Pay (USDT). O pedido só vira pago após o servidor reler a ordem na Binance. */
export function BinanceCheckout({
  items,
  idempotencyKey,
  couponCode,
  totalCents,
}: {
  items: Items;
  idempotencyKey: string;
  couponCode?: string | undefined;
  totalCents: number;
}) {
  const { data: info, isLoading } = useBinanceInfo();
  const start = useServerFn(startCheckoutBinance);
  const refresh = useServerFn(refreshBinanceCharge);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [charge, setCharge] = useState<Charge | null>(null);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"idle" | "waiting" | "paid" | "expired">("idle");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  async function check(silent = false) {
    if (!orderId) return;
    if (!silent) setBusy(true);
    try {
      const r = await refresh({ data: { kind: "order", id: orderId } });
      if (PAID.includes(r.status)) setState("paid");
      else if (r.status === "cancelled") setState("expired");
      else if (!silent) toast.info("Pagamento ainda não identificado. Aguarde alguns instantes.");
    } catch (e) {
      if (!silent) toast.error(e instanceof Error ? e.message : "Não foi possível verificar.");
    } finally {
      if (!silent) setBusy(false);
    }
  }

  useEffect(() => {
    if (state !== "waiting" || !orderId) return;
    timer.current = setInterval(() => void check(true), 6000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, orderId]);

  async function begin() {
    setBusy(true);
    try {
      const r = await start({
        data: { idempotencyKey, items, couponCode: couponCode || undefined },
      });
      setOrderId(r.orderId);
      setCharge(r);
      setState("waiting");
    } catch (e) {
      if (!handleIdentityRequired(e))
        toast.error(e instanceof Error ? e.message : "Não foi possível gerar a cobrança.");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading)
    return (
      <Button className="mt-6 h-12 w-full" disabled>
        <Loader2 className="animate-spin" />
        Carregando
      </Button>
    );
  if (!info?.ready || !info.rate)
    return (
      <p className="mt-6 rounded-md border border-border p-3 text-center text-sm text-muted-foreground">
        Pagamento com Binance ainda não está liberado. Use o PIX.
      </p>
    );
  if (state === "paid")
    return (
      <div className="mt-6 rounded-lg border border-primary/40 bg-primary/10 p-4 text-center">
        <CheckCircle2 className="mx-auto size-7 text-primary" />
        <p className="mt-2 font-semibold">Pagamento confirmado</p>
        <Button asChild className="mt-3 w-full">
          <Link to="/dashboard/pedidos">Ver minhas compras</Link>
        </Button>
      </div>
    );
  if (state === "expired")
    return (
      <p className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-center text-sm">
        A cobrança venceu sem pagamento e o pedido foi cancelado. Atualize a página para tentar de
        novo.
      </p>
    );
  return (
    <div className="mt-6 space-y-3">
      <div className="rounded-md border border-border bg-background/40 p-3 text-sm">
        <p className="flex justify-between">
          <span className="text-muted-foreground">Total em USDT</span>
          <span className="font-semibold">
            {charge?.usdt ?? usdtPreview(totalCents, info.rate)} USDT
          </span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Cotação: R${" "}
          {info.rate.toLocaleString("pt-BR", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 4,
          })}{" "}
          por 1 USDT
        </p>
      </div>
      {charge ? (
        <ChargeView charge={charge} busy={busy} onCheck={() => void check()} />
      ) : (
        <Button className="h-12 w-full" onClick={() => void begin()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}Pagar com Binance (USDT)
        </Button>
      )}
    </div>
  );
}

/** Carteira: recarga em USDT. O saldo entra após confirmação na Binance e conferência manual (fase beta). */
export function WalletBinanceTopup({ amountCents }: { amountCents: number }) {
  const { data: info, isLoading } = useBinanceInfo();
  const create = useServerFn(createWalletTopupBinance);
  const refresh = useServerFn(refreshBinanceCharge);
  const qc = useQueryClient();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [topupId, setTopupId] = useState<string | null>(null);
  const [charge, setCharge] = useState<Charge | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function begin() {
    setBusy(true);
    try {
      const r = await create({ data: { amountCents, idempotencyKey: key } });
      setTopupId(r.topupId);
      setCharge(r);
    } catch (e) {
      if (!handleIdentityRequired(e))
        toast.error(e instanceof Error ? e.message : "Não foi possível gerar a cobrança.");
      setKey(crypto.randomUUID());
    } finally {
      setBusy(false);
    }
  }
  async function check() {
    if (!topupId) return;
    setBusy(true);
    try {
      const r = await refresh({ data: { kind: "wallet_topup", id: topupId } });
      if (["awaiting_review", "confirmed"].includes(r.status)) {
        setDone(true);
        await qc.invalidateQueries({ queryKey: ["customer-portal"] });
      } else if (["cancelled", "failed"].includes(r.status)) {
        toast.error("A cobrança venceu sem pagamento. Gere uma nova.");
        setCharge(null);
        setTopupId(null);
        setKey(crypto.randomUUID());
      } else toast.info("Pagamento ainda não identificado. Aguarde alguns instantes.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível verificar.");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading)
    return (
      <Button className="h-12 w-full" disabled>
        <Loader2 className="animate-spin" />
        Carregando
      </Button>
    );
  if (!info?.ready || !info.rate)
    return (
      <p className="rounded-md border border-border p-3 text-center text-sm text-muted-foreground">
        Recarga com Binance ainda não está liberada.
      </p>
    );
  if (!Number.isInteger(amountCents) || amountCents < info.minimumCents)
    return (
      <p className="text-sm text-destructive">
        Informe um valor de pelo menos R$ {(info.minimumCents / 100).toFixed(2).replace(".", ",")}.
      </p>
    );
  if (done)
    return (
      <div className="rounded-lg border border-primary/40 bg-primary/10 p-4 text-center">
        <Check className="mx-auto size-7 text-primary" />
        <p className="mt-2 font-semibold">Pagamento recebido</p>
        <p className="mt-1 text-xs text-muted-foreground">
          O saldo já foi adicionado à sua carteira.
        </p>
      </div>
    );
  return (
    <div className="space-y-3">
      <p className="text-center text-sm text-muted-foreground">
        Você paga{" "}
        <span className="font-semibold text-foreground">
          {charge?.usdt ?? usdtPreview(amountCents, info.rate)} USDT
        </span>{" "}
        · cotação R${" "}
        {info.rate.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
      </p>
      {charge ? (
        <ChargeView charge={charge} busy={busy} onCheck={() => void check()} />
      ) : (
        <Button className="h-12 w-full" onClick={() => void begin()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}Gerar cobrança Binance (USDT)
        </Button>
      )}
    </div>
  );
}
