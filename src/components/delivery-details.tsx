import { useMemo, useState } from "react";
import { AlertTriangle, Copy, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  copyText,
  fieldTitle,
  KIND_LABEL_HINT,
  labeledText,
  parseDelivery,
  type DeliveryField,
  type DeliveryMapping,
} from "@/lib/delivery-fields";

async function doCopy(text: string, msg: string) {
  if (await copyText(text)) toast.success(msg);
  else toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
}

function FieldRow({ f }: { f: DeliveryField }) {
  const hidden = f.kind === "secret" || f.kind === "totp_seed";
  const [show, setShow] = useState(!hidden);
  const title = fieldTitle(f);
  const hint = KIND_LABEL_HINT[f.kind];
  return (
    <div className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 sm:w-56 sm:shrink-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <code className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md bg-muted px-3 py-2 font-mono text-sm text-foreground">
          {show ? f.value : "••••••••••"}
        </code>
        {hidden && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={show ? `Ocultar ${title}` : `Mostrar ${title}`}
            onClick={() => setShow((s) => !s)}
          >
            {show ? <EyeOff /> : <Eye />}
          </Button>
        )}
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label={`Copiar ${title}`}
          onClick={() => void doCopy(f.value, `${f.label} copiado.`)}
        >
          <Copy />
        </Button>
      </div>
    </div>
  );
}

/** Detalhes de um item entregue. Sem numeração de unidade nem posição no lote. */
export function DeliveryDetails({
  productName,
  value,
  mapping,
  adminView = false,
}: {
  productName: string;
  value: string;
  mapping: DeliveryMapping | null;
  adminView?: boolean;
}) {
  const units = useMemo(() => parseDelivery(value, mapping), [value, mapping]);
  const anyUnmapped = units.some((u) => u.unmapped);
  return (
    <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Produto
          </p>
          <p className="mt-0.5 font-display text-lg font-semibold break-words">{productName}</p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() =>
            void doCopy(labeledText(productName, units), "Todos os detalhes copiados.")
          }
        >
          <Copy />
          Copiar todos os detalhes
        </Button>
      </div>
      {anyUnmapped && adminView && (
        <p className="mt-3 flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          Mapeamento de campos pendente para este produto: os dados não foram identificados e
          aparecem sem rótulo. Cadastre o mapeamento no painel.
        </p>
      )}
      <div className="mt-3 space-y-3">
        {units.map((u, i) => (
          <div key={i} className="rounded-md border border-border bg-background/40 px-4">
            {u.unmapped ? (
              <FieldRow f={{ label: "Dados da entrega", kind: "text", value: u.raw }} />
            ) : (
              u.fields.map((f) => <FieldRow key={f.label} f={f} />)
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
