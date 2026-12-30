import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Copy, ExternalLink, Eye, EyeOff, Package } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type DeliveredItem = {
  id: string;
  productName: string;
  status: string;
  value: string | null;
};

type Field = { label: string; value: string; secret: boolean };

const SECRET = /senha|password|pass\b|2fa|token|cookie|chave|secret|pin|recupera/i;

/** Lê "Rótulo: valor" linha a linha a partir do texto REAL entregue. Nada é inventado. */
function parseFields(text: string): { fields: Field[]; notes: string[] } {
  const fields: Field[] = [];
  const notes: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^([^:|]{1,40})\s*[:|]\s*(.+)$/);
    if (m && !/^https?$/i.test(m[1]!.trim()))
      fields.push({ label: m[1]!.trim(), value: m[2]!.trim(), secret: SECRET.test(m[1]!) });
    else notes.push(line);
  }
  return { fields, notes };
}

const firstUrl = (text: string) => text.match(/https?:\/\/[^\s]+/)?.[0] ?? null;
const copy = (v: string, msg: string) =>
  navigator.clipboard.writeText(v).then(
    () => toast.success(msg),
    () => toast.error("Não foi possível copiar."),
  );

function FieldRow({ f }: { f: Field }) {
  const [show, setShow] = useState(!f.secret);
  return (
    <div className="psd-field">
      <p className="psd-label">{f.label}</p>
      <div className="flex items-center gap-2">
        <code className="psd-value">{show ? f.value : "••••••••••"}</code>
        {f.secret && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={show ? "Ocultar" : "Mostrar"}
            onClick={() => setShow(!show)}
          >
            {show ? <EyeOff /> : <Eye />}
          </Button>
        )}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={`Copiar ${f.label}`}
          onClick={() => void copy(f.value, `${f.label} copiado.`)}
        >
          <Copy />
        </Button>
      </div>
    </div>
  );
}

function ItemBlock({ it }: { it: DeliveredItem }) {
  const parsed = useMemo(() => parseFields(it.value ?? ""), [it.value]);
  const url = it.value ? firstUrl(it.value) : null;
  return (
    <div className="psd-item">
      <p className="flex items-center gap-2 font-semibold">
        <Package className="size-4 text-primary" />
        {it.productName}
      </p>
      {it.status === "delivered" && it.value ? (
        <>
          <p className="psd-section">Dados do seu produto</p>
          {parsed.fields.length > 0 ? (
            <div className="space-y-2">
              {parsed.fields.map((f, i) => (
                <FieldRow key={`${f.label}-${i}`} f={f} />
              ))}
            </div>
          ) : null}
          {parsed.notes.length > 0 && <pre className="psd-notes">{parsed.notes.join("\n")}</pre>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                if (it.value) void copy(it.value, "Dados copiados.");
              }}
            >
              <Copy />
              Copiar dados
            </Button>
            {url && (
              <Button asChild size="sm" variant="outline">
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink />
                  Acessar produto
                </a>
              </Button>
            )}
          </div>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          A entrega está sendo preparada. Ela também aparece em Meus pedidos.
        </p>
      )}
    </div>
  );
}

/** Janela pós-compra: mostra só a entrega real daquele pedido (o servidor confere o dono). */
export function PurchaseSuccessDialog({
  open,
  onOpenChange,
  orderId,
  items,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orderId: string;
  items: DeliveredItem[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="psd max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="items-center text-center">
          <span className="psd-check">
            <CheckCircle2 className="size-9" />
          </span>
          <DialogTitle className="font-display text-2xl">Pagamento confirmado</DialogTitle>
          <DialogDescription>
            {items.length > 0 &&
            items.every((it) => it.status === "delivered" && Boolean(it.value?.trim()))
              ? "Entrega concluída. Seus dados estão disponíveis."
              : "Pagamento confirmado. Entrega pendente."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {items.map((it) => (
            <ItemBlock key={it.id} it={it} />
          ))}
        </div>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" className="flex-1">
            <Link to="/dashboard/pedidos/$id" params={{ id: orderId }}>
              Ver pedido
            </Link>
          </Button>
          <Button asChild className="flex-1">
            <a href={`/dashboard/ativos?pedido=${orderId}`}>Ir para meus produtos</a>
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          Você pode abrir estes dados de novo em Meus pedidos.
        </p>
      </DialogContent>
    </Dialog>
  );
}
