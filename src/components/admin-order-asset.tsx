import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Copy, ExternalLink, Eye } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/delivery-fields";
import { revealOrderItemAsset } from "@/lib/admin-orders.functions";
import { DeliveryDetails } from "@/components/delivery-details";
import { bmAssetId as bmId } from "@/lib/bm-asset-id";

const URL_RE = /https?:\/\/[^\s|]+/g;

export function AdminOrderAsset({
  orderItemId,
  productName,
}: {
  orderItemId: string;
  productName: string;
}) {
  const reveal = useServerFn(revealOrderItemAsset);
  const [open, setOpen] = useState(false);
  const q = useMutation({
    mutationFn: () => reveal({ data: { orderItemId } }),
    onError: (e: Error) => toast.error(e.message),
  });
  const r = q.data;

  if (!open)
    return (
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setOpen(true);
          q.mutate();
        }}
      >
        <Eye />
        Ver ativo entregue
      </Button>
    );
  if (q.isPending) return <p className="text-muted-foreground">Carregando ativo…</p>;
  if (!r) return null;

  return (
    <div className="mt-2 space-y-3">
      {r.problem && (
        <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-foreground">
          <AlertTriangle className="size-4 shrink-0 text-warning" />
          {r.problem}
        </p>
      )}
      {r.assets.map((a) => {
        const value = a.value ?? "";
        const links = value.match(URL_RE) ?? [];
        const id = bmId(value);
        return (
          <div key={a.inventoryItemId} className="space-y-2 rounded-md border border-border p-3">
            <div className="grid gap-1 text-xs text-muted-foreground">
              <p>
                Unidade de estoque (ID interno):{" "}
                <code className="text-foreground">{a.inventoryItemId}</code>
              </p>
              <p>
                Lote: {a.batchLabel ?? "—"} · Situação da unidade: {a.status}
                {a.deliveredAt
                  ? ` · entregue em ${new Date(a.deliveredAt).toLocaleString("pt-BR")}`
                  : ""}
              </p>
              <p>
                ID real do ativo:{" "}
                {id ? (
                  <code className="text-foreground">{id}</code>
                ) : (
                  "não cadastrado neste formato"
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {links.map((l, i) => (
                <Button key={l + i} size="sm" variant="outline" asChild>
                  <a href={l} target="_blank" rel="noopener noreferrer">
                    <ExternalLink />
                    Abrir link {links.length > 1 ? i + 1 : ""}
                  </a>
                </Button>
              ))}
              {value && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () =>
                    (await copyText(value))
                      ? toast.success("Dados copiados.")
                      : toast.error("Não foi possível copiar.")
                  }
                >
                  <Copy />
                  Copiar dados
                </Button>
              )}
            </div>
            {value ? (
              <DeliveryDetails productName={productName} value={value} mapping={null} adminView />
            ) : (
              <p className="text-muted-foreground">Unidade sem conteúdo cadastrado.</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
