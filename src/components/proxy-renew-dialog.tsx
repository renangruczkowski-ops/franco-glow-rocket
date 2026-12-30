import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useCustomerPortal } from "@/lib/use-customer-portal";

/** Resumo de renovação. A renovação no fornecedor ainda está travada no servidor, então
 *  nada é cobrado aqui: o cliente vê o resumo e a limitação, sem botão de confirmação. */
export function ProxyRenewDialog({
  code,
  name,
  cycleDays,
  cycleEnd,
}: {
  code: string;
  name: string;
  cycleDays: number;
  cycleEnd: string | null;
}) {
  const { data, isLoading } = useCustomerPortal();
  const last = data?.wallet?.[0];
  const cents = (last?.real_balance_after_cents ?? 0) + (last?.promo_balance_after_cents ?? 0);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <RotateCw className="size-4" /> Renovar
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Renovar proxy</DialogTitle>
          <DialogDescription>
            Confira o resumo. Nenhum valor é cobrado nesta tela.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Proxy</dt>
          <dd className="break-words">
            {code} · {name}
          </dd>
          <dt className="text-muted-foreground">Período</dt>
          <dd>{cycleDays} dias</dd>
          <dt className="text-muted-foreground">Vencimento atual</dt>
          <dd>{cycleEnd ? new Date(cycleEnd).toLocaleDateString("pt-BR") : "—"}</dd>
          <dt className="text-muted-foreground">Valor da renovação</dt>
          <dd>Será informado pelo fornecedor ao liberar</dd>
          <dt className="text-muted-foreground">Saldo disponível</dt>
          <dd>
            {isLoading
              ? "…"
              : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          </dd>
        </dl>
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-xs">
          A renovação pelo painel ainda não foi liberada. Quando estiver ativa, ela estende este
          pedido no fornecedor com confirmação antes da cobrança na carteira. A manutenção do mesmo
          IP depende do fornecedor e não é garantida. Para renovar agora, fale com o suporte.
        </p>
        <Button disabled className="w-full">
          Confirmar renovação (indisponível)
        </Button>
      </DialogContent>
    </Dialog>
  );
}
