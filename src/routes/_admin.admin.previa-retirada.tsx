import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, MessageCircle, Package, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { previewWithdrawalNotice, type PreviewPurchaseStage } from "@/lib/withdrawal-preview";
import { platformLinks } from "@/lib/platform-links";

export const Route = createFileRoute("/_admin/admin/previa-retirada")({
  head: () => ({
    meta: [
      { title: "Prévia de retirada | Admin Franco" },
      {
        name: "description",
        content: "Demonstração administrativa de avisos após a compra, sem pedidos reais.",
      },
      { property: "og:title", content: "Prévia de retirada | Admin Franco" },
      {
        property: "og:description",
        content: "Demonstração privada de entrega pronta e retirada após o pagamento.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WithdrawalPreview,
});

function WithdrawalPreview() {
  const [stage, setStage] = useState<PreviewPurchaseStage>("before_purchase");
  if (!import.meta.env.DEV && import.meta.env.MODE !== "development") {
    return <h1 className="text-xl font-semibold">Prévia indisponível</h1>;
  }
  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-warning">
          Simulação · sem compra ou cobrança real
        </p>
        <h1 className="mt-2 text-2xl font-bold">Entrega e retirada</h1>
      </header>
      <div className="flex flex-wrap gap-2" aria-label="Etapa da simulação">
        <Button
          variant={stage === "before_purchase" ? "default" : "outline"}
          onClick={() => setStage("before_purchase")}
        >
          Antes da compra
        </Button>
        <Button
          variant={stage === "awaiting_payment" ? "default" : "outline"}
          onClick={() => setStage("awaiting_payment")}
        >
          Pedido criado
        </Button>
        <Button
          variant={stage === "confirmed" ? "default" : "outline"}
          onClick={() => setStage("confirmed")}
        >
          <CheckCircle2 className="size-4" />
          Simular pagamento confirmado
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="Reiniciar simulação"
          aria-label="Reiniciar simulação"
          onClick={() => setStage("before_purchase")}
        >
          <RotateCcw className="size-4" />
        </Button>
      </div>
      <h2 className="text-lg font-semibold">
        {stage === "before_purchase" ? "Produtos" : "Meus pedidos · demonstração"}
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {(["ready", "withdrawal"] as const).map((fulfillment) => (
          <article
            key={fulfillment}
            className="rounded-lg border border-border bg-surface p-5"
            data-testid={`example-${fulfillment}`}
          >
            <Package className="mb-3 size-6 text-brand" />
            <h3 className="text-lg font-semibold">
              {fulfillment === "ready"
                ? "Exemplo A · estoque pronto"
                : "Exemplo B · sem estoque pronto"}
            </h3>
            {stage === "before_purchase" ? (
              <p className="mt-3 text-sm text-muted-foreground">Compra ainda não realizada.</p>
            ) : stage === "awaiting_payment" ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Aguardando confirmação do pagamento.
              </p>
            ) : fulfillment === "ready" ? (
              <p className="mt-3 text-sm text-success">
                Pagamento confirmado. Entrega normal preservada, sem aviso de retirada.
              </p>
            ) : null}
            {previewWithdrawalNotice(stage, fulfillment) && (
              <div className="mt-4 border-t border-border pt-4" data-testid="withdrawal-notice">
                <h4 className="flex items-center gap-2 font-semibold text-warning">
                  <MessageCircle className="size-5 shrink-0" />
                  Retirada pelo WhatsApp
                </h4>
                <p className="mt-2 text-sm leading-6">
                  Pagamento confirmado! Para retirar este produto, entre em contato com nossa equipe
                  pelo WhatsApp e informe o código do seu pedido.
                </p>
                <Button asChild className="mt-3">
                  <a href={platformLinks.whatsapp} target="_blank" rel="noreferrer">
                    <MessageCircle className="size-4" />
                    Retirar pelo WhatsApp
                  </a>
                </Button>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
