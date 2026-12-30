import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardCheck, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getAsaasPreparation,
  prepareAsaasControlledOrder,
  cancelAsaasPreparation,
} from "@/lib/asaas-preparation.functions";
const brl = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);
export function AsaasAdminPreparation() {
  const get = useServerFn(getAsaasPreparation),
    prepare = useServerFn(prepareAsaasControlledOrder),
    cancel = useServerFn(cancelAsaasPreparation);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["asaas-admin-preparation"], queryFn: () => get() });
  const [buyer, setBuyer] = useState(""),
    [product, setProduct] = useState(""),
    [quantity, setQuantity] = useState("1"),
    [amount, setAmount] = useState(""),
    [authorization, setAuthorization] = useState("");
  const [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [key, setKey] = useState<string | null>(null);
  const selected = q.data?.products.find((p) => String(p.id) === product);
  const pending = q.data?.preparations.find((p) => p.status !== "cancelled");
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["asaas-admin-preparation"] }),
      qc.invalidateQueries({ queryKey: ["admin-pix-charges"] }),
    ]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!confirmed || busy) return;
    const normalized = amount.trim().replace(",", ".");
    if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
      toast.error("Informe o valor em reais, com até duas casas decimais.");
      return;
    }
    const requestKey = key ?? crypto.randomUUID();
    setKey(requestKey);
    setBusy(true);
    try {
      await prepare({
        data: {
          buyerId: buyer,
          productId: Number(product),
          quantity: Number(quantity),
          amountCents: Math.round(Number(normalized) * 100),
          authorization,
          confirmed: true,
          idempotencyKey: requestKey,
        },
      });
      toast.success("Pedido preparado sem cobrança. Reserva e autorização registradas.");
      setKey(null);
      setConfirmed(false);
      await invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível preparar.");
    } finally {
      setBusy(false);
    }
  }
  async function cancelPreparation(orderId: string) {
    if (
      !window.confirm(
        "Cancelar esta preparação? As unidades só serão liberadas se nenhuma cobrança tiver sido iniciada.",
      )
    )
      return;
    setBusy(true);
    try {
      await cancel({ data: { orderId } });
      toast.success("Preparação cancelada; reserva liberada.");
      await invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Cancelamento recusado.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mt-8 border-t border-border pt-6" aria-labelledby="asaas-preparation-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="asaas-preparation-title" className="font-display text-lg font-semibold">
          Preparação controlada Asaas
        </h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Atualizar preparação"
          title="Atualizar preparação"
          disabled={q.isFetching}
          onClick={() => void q.refetch()}
        >
          <RefreshCw />
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Sem cobrança · Sicoob permanece para os demais pedidos · Reserva mantida até cancelamento
        seguro.
      </p>
      {q.isPending ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : q.error ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Não foi possível carregar."}
        </p>
      ) : (
        <>
          {!pending && (
            <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="asaas-buyer" className="mb-2 block text-sm">
                  Conta Admin compradora
                </label>
                <Select
                  value={buyer}
                  onValueChange={(v) => {
                    setBuyer(v);
                    setKey(null);
                  }}
                  disabled={busy}
                >
                  <SelectTrigger id="asaas-buyer">
                    <SelectValue placeholder="Selecionar conta" />
                  </SelectTrigger>
                  <SelectContent>
                    {q.data?.buyers.map((b) => (
                      <SelectItem key={b.user_id} value={b.user_id}>
                        {b.email || b.display_name || b.username || b.user_id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label htmlFor="asaas-product" className="mb-2 block text-sm">
                  Produto digital
                </label>
                <Select
                  value={product}
                  onValueChange={(v) => {
                    setProduct(v);
                    setKey(null);
                  }}
                  disabled={busy}
                >
                  <SelectTrigger id="asaas-product">
                    <SelectValue placeholder="Selecionar produto" />
                  </SelectTrigger>
                  <SelectContent>
                    {q.data?.products.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name} · {brl(p.price_cents)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label htmlFor="asaas-quantity" className="mb-2 block text-sm">
                  Quantidade
                </label>
                <Input
                  id="asaas-quantity"
                  type="number"
                  min="1"
                  max="100"
                  required
                  value={quantity}
                  disabled={busy}
                  onChange={(e) => {
                    setQuantity(e.target.value);
                    setKey(null);
                  }}
                />
              </div>
              <div>
                <label htmlFor="asaas-amount" className="mb-2 block text-sm">
                  Valor total autorizado (R$)
                </label>
                <Input
                  id="asaas-amount"
                  inputMode="decimal"
                  required
                  value={amount}
                  disabled={busy}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setKey(null);
                  }}
                />
                {selected && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Preço atual × quantidade: {brl(selected.price_cents * (Number(quantity) || 0))}{" "}
                    · Estoque: {selected.stock}
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="asaas-authorization" className="mb-2 block text-sm">
                  Registro da autorização de preparação
                </label>
                <Input
                  id="asaas-authorization"
                  required
                  minLength={5}
                  maxLength={500}
                  value={authorization}
                  disabled={busy}
                  onChange={(e) => {
                    setAuthorization(e.target.value);
                    setKey(null);
                  }}
                />
              </div>
              <label className="flex items-start gap-3 text-sm sm:col-span-2">
                <Checkbox
                  checked={confirmed}
                  disabled={busy}
                  onCheckedChange={(v) => setConfirmed(v === true)}
                  aria-label="Autorizo somente a preparação sem cobrança"
                />
                <span>
                  Autorizo somente este pedido e a reserva das unidades, sem gerar PIX ou cobrança.
                </span>
              </label>
              <Button
                type="submit"
                disabled={busy || !confirmed || !buyer || !product}
                className="w-fit"
              >
                <ClipboardCheck />
                {busy ? "Preparando…" : "Preparar sem cobrança"}
              </Button>
            </form>
          )}
          <div className="mt-6 divide-y divide-border">
            {q.data?.preparations.map((p) => (
              <div
                key={p.order_id}
                className="flex flex-wrap items-start justify-between gap-3 py-4"
              >
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">
                    Pedido #{p.orderNumber ?? "—"} ·{" "}
                    {p.status === "prepared"
                      ? "Preparado sem cobrança"
                      : p.status === "cancelled"
                        ? "Preparação cancelada"
                        : "Cobrança iniciada / revisão"}
                  </p>
                  <p className="mt-1 break-words text-muted-foreground">
                    {q.data?.buyers.find((b) => b.user_id === p.buyer_id)?.email ?? "Conta Admin"} ·
                    Produto #{p.product_id} · {p.quantity} unidade(s) · {brl(p.amount_cents)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Autorizado em {new Date(p.authorized_at).toLocaleString("pt-BR")}
                  </p>
                  <p className="mt-1 break-words text-xs text-muted-foreground">
                    {p.authorization_note}
                  </p>
                </div>
                {p.canCancel && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void cancelPreparation(p.order_id)}
                  >
                    <X />
                    Cancelar preparação
                  </Button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
