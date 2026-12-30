import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { getManagedBatchRemoval, removeManagedBatch } from "@/lib/admin-batch-manage.functions";

/** Confirmação de exclusão de um lote inteiro (Estoque). */
export function BatchRemoveDialog({
  id,
  onClose,
  onChanged,
}: {
  id: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const get = useServerFn(getManagedBatchRemoval);
  const rem = useServerFn(removeManagedBatch);
  const [ack, setAck] = useState(false);
  useEffect(() => {
    setAck(false);
  }, [id]);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["managed-batch-removal", id],
    queryFn: () => {
      if (!id) throw new Error("Selecione um lote.");
      return get({ data: { batchId: id } });
    },
    enabled: !!id,
  });
  const del = useMutation({
    mutationFn: () => {
      if (!id) throw new Error("Selecione um lote.");
      return rem({ data: { batchId: id, confirmHistory: ack } });
    },
    onSuccess: (r) => {
      toast.success(
        `Lote apagado junto com ${r.unitsRemoved} unidade(s). O estoque disponível diminuiu.`,
      );
      onChanged();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const canConfirm = !!data?.removable && (!data.hasHistory || ack);
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && !del.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Apagar lote</DialogTitle>
          <DialogDescription>Confira o que será removido antes de confirmar.</DialogDescription>
        </DialogHeader>
        {isLoading && (
          <p className="text-sm text-muted-foreground" role="status">
            Verificando vínculos do lote…
          </p>
        )}
        {isError && (
          <p className="text-sm text-destructive" role="alert">
            Não foi possível verificar o lote: {(error as Error)?.message ?? "erro inesperado"}{" "}
            <Button size="sm" variant="outline" className="ml-2" onClick={() => refetch()}>
              Tentar novamente
            </Button>
          </p>
        )}
        {!isError && data && (
          <div className="space-y-3 text-sm">
            <p>
              <span className="font-medium">{data.label}</span>
              {data.environment === "sandbox" && (
                <span className="text-muted-foreground"> (teste)</span>
              )}{" "}
              — {data.units} unidade(s)
            </p>
            {data.removable ? (
              <>
                {data.hasHistory && (
                  <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs">
                    <p>Este lote tem histórico: {data.history.join("; ")}.</p>
                    <p>
                      Os pedidos e pagamentos continuam no Financeiro, e quem comprou continua vendo
                      os dados que recebeu. Saem do sistema as unidades, as reservas antigas e as
                      movimentações deste lote.
                    </p>
                    {data.realOrders > 0 && (
                      <p className="font-medium text-destructive">
                        Atenção: há {data.realOrders} pedido(s) de produção pago(s) sem marca de
                        teste ligado(s) a este lote. Confira se é mesmo um lote de teste.
                      </p>
                    )}
                    <label className="flex items-start gap-2 font-medium">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={ack}
                        onChange={(e) => setAck(e.target.checked)}
                        disabled={del.isPending}
                      />
                      Entendo e quero apagar este lote mesmo com histórico.
                    </label>
                  </div>
                )}
                <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
                  Atenção: o preview usa o mesmo banco do site publicado. Apagar este lote remove
                  agora as {data.units} unidade(s) do estoque real da loja e não dá para desfazer. A
                  remoção fica registrada no histórico.
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={del.isPending || !canConfirm}
                    onClick={() => del.mutate()}
                  >
                    {del.isPending ? "Apagando…" : "Confirmar e apagar lote"}
                  </Button>
                  <Button size="sm" variant="outline" disabled={del.isPending} onClick={onClose}>
                    Cancelar
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="rounded-md border border-border bg-muted/40 p-2 text-xs">
                  Este lote ainda não pode ser apagado: {data.blockers.join("; ")}. Aguarde o pedido
                  ser pago ou vencer e tente de novo.
                </p>
                <Button size="sm" variant="outline" onClick={onClose}>
                  Entendi
                </Button>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
