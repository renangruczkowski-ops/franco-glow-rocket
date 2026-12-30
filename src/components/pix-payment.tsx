import { trackEvent } from "@/lib/analytics";
import { handleIdentityRequired } from "@/lib/identity-redirect";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { Check, CheckCircle2, Copy, Loader2, QrCode, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  getOrderPaymentStatus,
  refreshSicoobOrderPayment,
  startCheckoutPix,
} from "@/lib/sicoob.functions";
import { getMyOrderDeliveries } from "@/lib/order-delivery.functions";
import { PurchaseSuccessDialog, type DeliveredItem } from "@/components/purchase-success-dialog";

type Pix = { copyPaste: string; expiresAt: string };
type Phase = "idle" | "waiting" | "identified" | "preparing" | "done" | "expired";
type Items = Array<{ productId: number; quantity: number }>;

const PAID = ["paid", "delivered", "completed", "awaiting_delivery", "processing"];
const POLL_MS = 3000;
const PROBE_EVERY = 4; // a cada ~12 s, uma releitura leve no Sicoob (reserva caso o aviso atrase)

/** PIX do pedido (Sicoob). O pedido só vira PAGO após o servidor conferir no banco; a tela apenas acompanha. */
export function PixPayment({
  items,
  idempotencyKey,
  onPaid,
  couponCode,
}: {
  items: Items;
  idempotencyKey: string;
  onPaid?: () => void;
  couponCode?: string | undefined;
}) {
  const start = useServerFn(startCheckoutPix);
  const status = useServerFn(getOrderPaymentStatus);
  const refresh = useServerFn(refreshSicoobOrderPayment);
  const deliveries = useServerFn(getMyOrderDeliveries);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [pix, setPix] = useState<Pix | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [delivered, setDelivered] = useState<DeliveredItem[]>([]);
  const [modal, setModal] = useState(false);
  const tick = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== "waiting") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);
  const handled = useRef(false);

  async function generate() {
    setBusy(true);
    setSlow(false);
    const slowTimer = setTimeout(() => setSlow(true), 4000);
    const t0 = performance.now();
    try {
      const r = await start({
        data: { idempotencyKey, items, couponCode: couponCode || undefined },
      });
      setOrderId(r.orderId);
      trackEvent("order_created", { entityType: "order", entityId: r.orderId });
      setPix({ copyPaste: r.copyPaste, expiresAt: r.expiresAt });
      setPhase("waiting");
      console.info("pix-timing click→QR ms", Math.round(performance.now() - t0));
    } catch (e) {
      if (!handleIdentityRequired(e))
        toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PIX.");
    } finally {
      clearTimeout(slowTimer);
      setBusy(false);
      setSlow(false);
    }
  }

  const onConfirmed = useCallback(
    async (id: string) => {
      if (handled.current) return;
      handled.current = true;
      setPhase("identified");
      onPaid?.();
      await new Promise((r) => setTimeout(r, 600));
      setPhase("preparing");
      // A entrega é feita no servidor junto com a confirmação; aqui só buscamos o resultado (dono conferido).
      for (let i = 0; i < 6; i++) {
        try {
          const r = await deliveries({ data: { orderId: id } });
          const list = (r.items ?? []) as DeliveredItem[];
          if (list.length && list.every((x) => x.status === "delivered")) {
            setDelivered(list);
            break;
          }
          if (i === 5) setDelivered(list);
        } catch {
          /* tenta de novo */
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      setPhase("done");
      setModal(true);
    },
    [deliveries, onPaid],
  );

  // Acompanha a situação do pedido enquanto o QR estiver na tela (só com a aba visível).
  useEffect(() => {
    if (phase !== "waiting" || !orderId || !pix) return;
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() > Date.parse(pix.expiresAt) + 35_000) {
        tick.current = PROBE_EVERY - 1;
      }
      tick.current += 1;
      const probe = tick.current % PROBE_EVERY === 0;
      try {
        const r = await status({ data: { orderId, probe } });
        if (PAID.includes(r.orderStatus)) void onConfirmed(orderId);
        else if (r.orderStatus === "cancelled") setPhase("expired");
      } catch {
        /* próxima rodada */
      }
    }, POLL_MS);
    // Ao voltar do app do banco (aba volta a ficar visível), confere na hora no Sicoob.
    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await status({ data: { orderId, probe: true } });
        if (PAID.includes(r.orderStatus)) void onConfirmed(orderId);
        else if (r.orderStatus === "cancelled") setPhase("expired");
      } catch {
        /* segue no ciclo normal */
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [phase, orderId, pix, status, onConfirmed]);

  async function check() {
    if (!orderId) return;
    setBusy(true);
    try {
      const r = await refresh({ data: { orderId } });
      if (PAID.includes(r.orderStatus)) void onConfirmed(orderId);
      else if (r.orderStatus === "cancelled") {
        setPhase("expired");
        toast.error("Este PIX expirou sem pagamento.");
      } else toast.info("Ainda não identificamos o pagamento. Pode levar alguns instantes.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível verificar agora.");
    } finally {
      setBusy(false);
    }
  }

  if (phase === "expired")
    return (
      <div className="mt-6 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-center">
        <XCircle className="mx-auto size-8 text-destructive" />
        <p className="mt-2 font-semibold">PIX expirado</p>
        <p className="mt-1 text-xs text-muted-foreground">
          O tempo de 3 minutos acabou e nada foi cobrado. Para comprar, gere um novo PIX.
        </p>
        <Button type="button" className="mt-3 w-full" onClick={() => window.location.reload()}>
          Gerar novo PIX
        </Button>
      </div>
    );

  if (phase === "identified" || phase === "preparing" || phase === "done")
    return (
      <div
        className="pix-done mt-6 rounded-lg border border-primary/40 bg-primary/10 p-4 text-center"
        role="status"
        aria-live="polite"
      >
        {phase === "done" ? (
          <Check className="mx-auto size-8 text-primary" />
        ) : (
          <CheckCircle2 className="pix-pop mx-auto size-9 text-primary" />
        )}
        <p className="mt-2 font-semibold">
          {phase === "identified"
            ? "Pagamento identificado!"
            : phase === "preparing"
              ? "Preparando sua entrega..."
              : "Pagamento confirmado"}
        </p>
        {phase === "preparing" && (
          <Loader2 className="mx-auto mt-2 size-4 animate-spin text-primary" />
        )}
        {phase === "done" && (
          <div className="mt-4 flex flex-col gap-2">
            <Button onClick={() => setModal(true)}>Ver meu produto</Button>
            <Button asChild variant="outline">
              <Link to="/dashboard/pedidos">Ver meus pedidos</Link>
            </Button>
          </div>
        )}
        {orderId && (
          <PurchaseSuccessDialog
            open={modal}
            onOpenChange={setModal}
            orderId={orderId}
            items={delivered}
          />
        )}
      </div>
    );

  if (!pix)
    return (
      <Button
        className="mt-6 h-12 w-full"
        onClick={() => void generate()}
        disabled={busy}
        aria-busy={busy}
      >
        {busy ? (
          <>
            <Loader2 className="animate-spin" />
            {slow ? "Estamos finalizando seu PIX..." : "Gerando seu PIX..."}
          </>
        ) : (
          <>
            <QrCode />
            Pagar com PIX
          </>
        )}
      </Button>
    );

  return (
    <div className="mt-6 space-y-3 rounded-lg border border-border p-4" data-testid="pix-ready">
      <p
        className="flex items-center justify-center gap-2 text-sm font-semibold text-primary"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="size-4 animate-spin" />
        Aguardando pagamento...
      </p>
      <p className="text-center text-sm font-medium">Escaneie o QR Code no app do seu banco</p>
      <div className="mx-auto w-fit rounded-md bg-card p-3">
        <QRCodeSVG
          value={pix.copyPaste}
          size={180}
          bgColor="transparent"
          fgColor="currentColor"
          className="text-foreground"
          aria-label="QR Code PIX"
        />
      </div>
      <div className="flex gap-2">
        <input
          readOnly
          value={pix.copyPaste}
          aria-label="PIX copia e cola"
          className="min-w-0 flex-1 truncate rounded-md border border-border bg-background px-2 text-xs"
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void navigator.clipboard.writeText(pix.copyPaste);
            toast.success("Código PIX copiado.");
          }}
        >
          <Copy />
          Copiar
        </Button>
      </div>
      {(() => {
        const left = Math.max(0, Math.ceil((Date.parse(pix.expiresAt) - now) / 1000));
        return left > 0 ? (
          <p className="text-center text-sm">
            Pague em{" "}
            <span className="font-mono font-semibold text-primary">
              {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}
            </span>{" "}
            · a confirmação é automática.
          </p>
        ) : (
          <p className="text-center text-sm text-muted-foreground">
            Tempo esgotado. Confirmando com o banco...
          </p>
        );
      })()}
      <Button
        className="w-full"
        variant="ghost"
        size="sm"
        onClick={() => void check()}
        disabled={busy}
      >
        {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}Já paguei, verificar
      </Button>
    </div>
  );
}
