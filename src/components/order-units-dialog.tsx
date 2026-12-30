import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Copy, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getMyOrderUnits, revealMyUnitField } from "@/lib/order-delivery.functions";
import { copyText } from "@/lib/delivery-fields";
import { orderStatusLabel } from "@/lib/order-labels";

async function doCopy(text: string, label: string) {
  if (await copyText(text)) toast.success(`${label} copiado.`);
  else toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
}

type Ctx = { orderId: string; orderItemId: string; unit: number };

function Field({
  ctx,
  label,
  value,
  secret,
}: {
  ctx: Ctx;
  label: string;
  value: string | null;
  secret: boolean;
}) {
  const reveal = useServerFn(revealMyUnitField);
  const [shown, setShown] = useState<string | null>(secret ? null : value);
  // Qual ação está esperando o servidor (só ações com busca protegida travam a espera).
  const [busy, setBusy] = useState<null | "reveal" | "copy">(null);
  // Campos sigilosos sempre buscam o valor no servidor (dono conferido a cada pedido).
  const fetchValue = async (kind: "reveal" | "copy") => {
    if (!secret) return value ?? "";
    setBusy(kind);
    try {
      return (await reveal({ data: { ...ctx, label } })).value;
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-col gap-1.5 border-b border-border py-3 last:border-b-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="flex min-w-0 items-start gap-2">
        <code className="max-h-48 min-w-0 flex-1 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md bg-muted px-3 py-2 font-mono text-sm">
          {shown ?? "••••••••••"}
        </code>
        {secret && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            aria-label={shown ? `Ocultar ${label}` : `Revelar ${label}`}
            onClick={async () => {
              if (shown) {
                setShown(null);
                return;
              }
              try {
                setShown(await fetchValue("reveal"));
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          >
            {shown ? (
              <>
                <EyeOff />
                Ocultar
              </>
            ) : (
              <>{busy === "reveal" ? <Loader2 className="animate-spin" /> : <Eye />}Revelar</>
            )}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy !== null}
          aria-label={`Copiar ${label}`}
          onClick={async () => {
            try {
              await doCopy(shown ?? (await fetchValue("copy")), label);
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        >
          {busy === "copy" ? <Loader2 className="animate-spin" /> : <Copy />}Copiar
        </Button>
      </div>
    </div>
  );
}

export function OrderUnitsDialog({
  orderId,
  orderNumber,
  onClose,
}: {
  orderId: string | null;
  orderNumber?: number | undefined;
  onClose: () => void;
}) {
  const fn = useServerFn(getMyOrderUnits);
  const q = useQuery({
    queryKey: ["my-order-units", orderId],
    queryFn: () => fn({ data: { orderId: orderId! } }),
    enabled: !!orderId,
    staleTime: 0,
  });
  const items = q.data?.items ?? [];
  const o = q.data?.order;
  const closed = !!o && ["cancelled", "refunded", "charged_back"].includes(o.status);
  const notice = !o
    ? ""
    : closed
      ? `Pedido ${orderStatusLabel(o.status).toLowerCase()}. Não há dados de entrega para consultar neste pedido.`
      : o.paymentStatus !== "confirmed"
        ? "Este pedido ainda não teve o pagamento confirmado."
        : "A entrega deste pedido ainda está em andamento.";
  return (
    <Dialog open={!!orderId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Produto do pedido #{orderNumber ?? ""}</DialogTitle>
          <DialogDescription>
            Dados exclusivos da sua conta. Não compartilhe senhas, tokens ou cookies.
          </DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : q.isError ? (
          <p className="text-sm text-destructive">
            {(q.error as Error).message || "Não foi possível carregar agora."}
          </p>
        ) : !items.length ? (
          <p className="text-sm text-muted-foreground">
            {closed
              ? notice
              : "Este pedido não tem produtos com entrega digital para consultar aqui."}
          </p>
        ) : (
          <div className="space-y-5">
            {items.map((it) => (
              <section key={it.orderItemId} className="space-y-3">
                <div>
                  <p className="font-display text-lg font-semibold break-words">{it.productName}</p>
                  <p className="text-xs text-muted-foreground">
                    Quantidade: {it.quantity}
                    {it.deliveredAt
                      ? ` · entregue em ${new Date(it.deliveredAt).toLocaleString("pt-BR")}`
                      : ""}
                  </p>
                </div>
                {it.status !== "delivered" ? (
                  <p className="rounded-md border border-border bg-muted/40 p-3 text-sm">
                    {notice}
                  </p>
                ) : (
                  it.units.map((u, i) => (
                    <div key={i} className="rounded-lg border border-border bg-surface px-4 py-2">
                      <p className="pt-1 text-sm font-semibold text-primary">Unidade {i + 1}</p>
                      {u.structured ? (
                        u.fields.map((f) => (
                          <Field
                            key={f.label}
                            ctx={{ orderId: orderId!, orderItemId: it.orderItemId, unit: i }}
                            label={f.label}
                            value={f.value}
                            secret={f.secret}
                          />
                        ))
                      ) : (
                        <>
                          <p className="mt-2 flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
                            <AlertTriangle className="size-4 shrink-0 text-warning" />
                            Os campos desta unidade ainda não foram identificados. O conteúdo
                            original está preservado e protegido abaixo.
                          </p>
                          <Field
                            ctx={{ orderId: orderId!, orderItemId: it.orderItemId, unit: i }}
                            label="Conteúdo original"
                            value={null}
                            secret
                          />
                        </>
                      )}
                    </div>
                  ))
                )}
              </section>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
