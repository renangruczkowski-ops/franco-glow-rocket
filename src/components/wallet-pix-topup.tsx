import { useState } from "react";
import { handleIdentityRequired } from "@/lib/identity-redirect";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Loader2, QrCode, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { createWalletTopupPix, refreshWalletTopup } from "@/lib/asaas.functions";

type WalletPix = { topupId: string; image: string | null; copyPaste: string; expiresAt: string };

export function WalletPixTopup({ amountCents }: { amountCents: number }) {
  const createTopup = useServerFn(createWalletTopupPix);
  const refreshTopup = useServerFn(refreshWalletTopup);
  const queryClient = useQueryClient();
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [pix, setPix] = useState<WalletPix | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const result = await createTopup({ data: { amountCents, idempotencyKey } });
      if (result.status === "confirmed" || result.status === "awaiting_review") {
        setConfirmed(true);
        await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
        return;
      }
      if (result.status === "unavailable") {
        toast.error(result.message);
        setIdempotencyKey(crypto.randomUUID());
        return;
      }
      if (!result.copyPaste || !result.expiresAt) throw new Error("O QR Code não foi recebido.");
      setPix({
        topupId: result.topupId,
        image: result.image,
        copyPaste: result.copyPaste,
        expiresAt: result.expiresAt,
      });
    } catch (error) {
      if (handleIdentityRequired(error)) return;
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o PIX.");
      setIdempotencyKey(crypto.randomUUID());
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    if (!pix) return;
    setBusy(true);
    try {
      const result = await refreshTopup({ data: { topupId: pix.topupId } });
      if (
        ["confirmed", "awaiting_review", "RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(
          result.status,
        )
      ) {
        setConfirmed(true);
        await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
        toast.success("Pagamento recebido. Saldo adicionado à sua carteira.");
      } else if (["cancelled", "failed"].includes(result.status)) {
        toast.error("Este PIX expirou sem pagamento. Gere um novo.");
        setPix(null);
        setIdempotencyKey(crypto.randomUUID());
      } else
        toast.info(
          "O pagamento ainda não foi identificado. Aguarde alguns instantes e tente novamente.",
        );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível verificar o pagamento.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!Number.isInteger(amountCents) || amountCents < 500)
    return <p className="text-sm text-destructive">Informe um valor de pelo menos R$ 5,00.</p>;
  if (confirmed)
    return (
      <div className="rounded-lg border border-primary/40 bg-primary/10 p-4 text-center">
        <Check className="mx-auto size-7 text-primary" />
        <p className="mt-2 font-semibold">Pagamento recebido</p>
        <p className="mt-1 text-xs text-muted-foreground">
          O saldo já foi adicionado à sua carteira.
        </p>
      </div>
    );
  if (!pix)
    return (
      <Button className="h-12 w-full" onClick={() => void create()} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <QrCode />}Gerar PIX para depositar
      </Button>
    );
  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <p className="text-center text-sm font-medium">Escaneie o QR Code no app do seu banco</p>
      {pix.image ? (
        <img
          src={`data:image/png;base64,${pix.image}`}
          alt="QR Code PIX"
          className="mx-auto size-48 rounded-md bg-card p-2"
        />
      ) : (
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
      )}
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
      <p className="text-center text-xs text-muted-foreground">
        Válido até {new Date(pix.expiresAt).toLocaleString("pt-BR")}
      </p>
      <Button className="w-full" variant="secondary" onClick={() => void check()} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}Já paguei, verificar saldo
      </Button>
    </div>
  );
}
