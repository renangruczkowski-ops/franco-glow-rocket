import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { brl } from "@/components/admin-crud";
import {
  cancelCreditRequest,
  createCreditRequest,
  executeCreditRequest,
  getRealCreditContext,
  requestCreditCode,
  verifyCreditPayment,
} from "@/lib/wallet-credit.functions";

const ACCEPT = ["application/pdf", "image/png", "image/jpeg"] as const;

async function toBase64(file: File) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000)
    s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Janela de crédito REAL: comprovante → conferência → código do próprio admin → confirmação. */
export function RealCreditPanel({
  userId,
  amountCents,
  reason,
}: {
  userId: string;
  amountCents: number;
  reason: string;
}) {
  const ctxFn = useServerFn(getRealCreditContext);
  const createFn = useServerFn(createCreditRequest);
  const verifyFn = useServerFn(verifyCreditPayment);
  const codeFn = useServerFn(requestCreditCode);
  const execFn = useServerFn(executeCreditRequest);
  const cancelFn = useServerFn(cancelCreditRequest);
  const [file, setFile] = useState<File | null>(null);
  const [paymentRef, setPaymentRef] = useState("");
  const [checked, setChecked] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);

  const ctx = useQuery({
    queryKey: ["real-credit-ctx", userId, amountCents],
    enabled: !!userId,
    queryFn: () => ctxFn({ data: { userId, amountCents } }),
  });
  const reset = () => {
    setRequestId(null);
    setCodeSent(false);
    setCode("");
    setChecked(false);
  };

  const prepare = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Anexe o comprovante do cliente.");
      if (!ACCEPT.includes(file.type as never) || file.size > 5 * 1024 * 1024)
        throw new Error("Envie PDF, JPG ou PNG de até 5 MB.");
      const { id } = await createFn({
        data: {
          userId,
          amountCents,
          reason: reason.trim(),
          paymentReference: paymentRef.trim(),
          receiptBase64: await toBase64(file),
          receiptMime: file.type as never,
        },
      });
      await verifyFn({
        data: {
          requestId: id,
          note: `Recebimento conferido na conta recebedora. Ref: ${paymentRef.trim()}`,
        },
      });
      return id;
    },
    onSuccess: (id) => {
      setRequestId(id);
      toast.success("Comprovante guardado e conferência registrada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const send = useMutation({
    mutationFn: () => codeFn({ data: { requestId: requestId! } }),
    onSuccess: () => setCodeSent(true),
    onError: (e: Error) => toast.error(e.message),
  });
  const confirm = useMutation({
    mutationFn: () => execFn({ data: { requestId: requestId!, code } }),
    onSuccess: () => {
      toast.success("Crédito real lançado uma única vez.");
      reset();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const cancel = useMutation({
    mutationFn: () => cancelFn({ data: { requestId: requestId! } }),
    onSuccess: reset,
    onError: (e: Error) => toast.error(e.message),
  });

  const c = ctx.data;
  // Qualquer alteração de cliente/valor depois de abrir a solicitação exige cancelar (o servidor também invalida).
  const locked = !!requestId;
  const canPrepare =
    !!userId &&
    amountCents > 0 &&
    reason.trim().length >= 8 &&
    !!file &&
    paymentRef.trim().length >= 4 &&
    checked &&
    !locked;

  return (
    <div className="grid gap-4 rounded-md border border-destructive/50 bg-destructive/5 p-4">
      <p className="text-sm font-bold uppercase tracking-wide text-destructive">
        PRODUÇÃO — SALDO REAL
      </p>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <dt className="text-muted-foreground">Administrador</dt>
        <dd>{c?.adminLabel ?? "—"}</dd>
        <dt className="text-muted-foreground">Cliente</dt>
        <dd>{c?.customerLabel ?? "—"}</dd>
        <dt className="text-muted-foreground">Valor do crédito</dt>
        <dd>{brl(amountCents)}</dd>
        <dt className="text-muted-foreground">Saldo atual</dt>
        <dd>{c ? brl(c.currentCents) : "—"}</dd>
        <dt className="text-muted-foreground">Saldo previsto</dt>
        <dd className="font-semibold">{c ? brl(c.predictedCents) : "—"}</dd>
      </dl>
      <div className="grid gap-2">
        <Label htmlFor="rc-file" className="text-xs text-muted-foreground">
          Comprovante do cliente (PDF, JPG ou PNG, até 5 MB) *
        </Label>
        <Input
          id="rc-file"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg"
          disabled={locked}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="rc-ref" className="text-xs text-muted-foreground">
          Referência do pagamento (ID da transação / E2E) *
        </Label>
        <Input
          id="rc-ref"
          value={paymentRef}
          disabled={locked}
          maxLength={120}
          onChange={(e) => setPaymentRef(e.target.value)}
        />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={checked}
          disabled={locked}
          onChange={(e) => setChecked(e.target.checked)}
        />
        Conferi que este pagamento foi recebido na conta recebedora.
      </label>
      {!locked && (
        <Button
          variant="outline"
          disabled={!canPrepare || prepare.isPending}
          onClick={() => prepare.mutate()}
        >
          {prepare.isPending ? "Guardando..." : "Registrar comprovante e conferência"}
        </Button>
      )}

      {locked && (
        <>
          <div className="rounded-md border border-border bg-background p-3 text-sm">
            <p>
              <span className="text-muted-foreground">Canal do código:</span>{" "}
              {c?.channel
                ? `${c.channel === "email" ? "E-mail" : "WhatsApp"} ${c.destinationMasked ?? ""}`
                : "Nenhum canal disponível"}
            </p>
            {c?.channelPendingReason && (
              <p className="mt-1 text-destructive" role="alert">
                {c.channelPendingReason} O crédito real permanece bloqueado.
              </p>
            )}
          </div>
          <Button
            variant="outline"
            disabled={!c?.channel || send.isPending}
            onClick={() => send.mutate()}
          >
            {codeSent ? "Reenviar código" : "Enviar código"}
          </Button>
          <div className="grid gap-2">
            <Label htmlFor="rc-code" className="text-xs text-muted-foreground">
              Código recebido
            </Label>
            <Input
              id="rc-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              disabled={!codeSent}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </div>
          <Button
            variant="destructive"
            disabled={!codeSent || code.length !== 6 || confirm.isPending}
            onClick={() => confirm.mutate()}
          >
            {confirm.isPending ? "Confirmando..." : "Confirmar crédito real"}
          </Button>
          <Button variant="ghost" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
            Cancelar solicitação
          </Button>
        </>
      )}
    </div>
  );
}
