import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, QrCode } from "lucide-react";
import { toast } from "sonner";
import { brl } from "@/lib/proxy";

/** PIX de um pedido de Proxy: QR Code, copia-e-cola e contagem regressiva. A confirmação vem do servidor. */
export function ProxyPixPanel({
  number,
  copyPaste,
  amountCents,
  expiresAt,
  expired,
  onCancel,
}: {
  number: number;
  copyPaste: string;
  amountCents: number;
  expiresAt: string;
  expired: boolean;
  onCancel: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000));
  const over = expired || left === 0;
  return (
    <div className="pxc-card" role="region" aria-label="Pagamento PIX">
      <h2 className="pxc-h2 flex items-center gap-2">
        <QrCode className="size-5" />
        Pague com PIX · PX-{String(number).padStart(6, "0")}
      </h2>
      {over ? (
        <>
          <p className="pxc-sub">Este PIX venceu e o pedido foi cancelado. Nada foi cobrado.</p>
          <button type="button" className="pxc-cta mt-4" onClick={onCancel}>
            Gerar novo pedido
          </button>
        </>
      ) : (
        <>
          <p className="pxc-sub">
            Valor <b>{brl(amountCents)}</b> · vence em{" "}
            <b aria-live="off">
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
            </b>
          </p>
          <div className="mx-auto my-4 w-fit rounded-xl bg-card p-3 ring-1 ring-border">
            <QRCodeSVG value={copyPaste} size={200} bgColor="transparent" fgColor="currentColor" />
          </div>
          <label className="pxc-kicker" htmlFor="pxc-pix-code">
            PIX copia e cola
          </label>
          <textarea
            id="pxc-pix-code"
            readOnly
            value={copyPaste}
            rows={3}
            className="mt-1 w-full resize-none rounded-lg border border-border bg-background p-2 text-xs"
            onFocus={(e) => e.currentTarget.select()}
          />
          <button
            type="button"
            className="pxc-cta mt-3 w-full"
            onClick={() => {
              void navigator.clipboard
                .writeText(copyPaste)
                .then(() => toast.success("Código PIX copiado."));
            }}
          >
            <Copy className="size-4" />
            Copiar código PIX
          </button>
          <p className="pxc-note mt-3" role="status">
            Aguardando o pagamento… a confirmação aparece aqui sozinha.
          </p>
        </>
      )}
    </div>
  );
}
