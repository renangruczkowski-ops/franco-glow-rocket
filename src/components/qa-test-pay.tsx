import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart-context";
import { payQaTestOrder } from "@/lib/order-delivery.functions";
import { useAdminIdentity } from "@/lib/use-admin-identity";
import { isQaName } from "@/lib/product-display";

/** Só aparece quando o carrinho tem exatamente 1 unidade de um produto "[TESTE]". Nenhuma cobrança. */
export function QaTestPay() {
  const { cart, remove } = useCart();
  const fn = useServerFn(payQaTestOrder);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const identity = useAdminIdentity();
  const first = cart[0];
  const line =
    cart.length === 1 &&
    first &&
    first.quantity === 1 &&
    (first.product.isQa || isQaName(first.product.name))
      ? first
      : null;
  // Informação interna de QA: membros e visitantes nunca veem este bloco (o servidor também recusa).
  if (!line || !identity.isAdmin) return null;
  async function pay() {
    setBusy(true);
    try {
      const r = await fn({
        data: { productId: Number(line!.product.id), idempotencyKey: crypto.randomUUID() },
      });
      remove(line!.product.id);
      await qc.invalidateQueries();
      toast.success("Pedido de teste confirmado. Nenhum valor foi cobrado.");
      void navigate({ to: "/dashboard/pedidos/$id", params: { id: r.orderId } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha no pagamento de teste.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 rounded-md border border-warning/40 bg-warning/10 p-3">
      <p className="text-xs text-muted-foreground">
        Produto fictício de teste. Este botão não cobra nada e entrega dados fictícios.
      </p>
      <Button variant="outline" className="mt-2 w-full" disabled={busy} onClick={pay}>
        <FlaskConical />
        {busy ? "Processando..." : "Pagar em modo teste"}
      </Button>
    </div>
  );
}
