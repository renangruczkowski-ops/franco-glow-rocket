import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/query-state";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { WalletPixTopup } from "@/components/wallet-pix-topup";
import { WalletTopupGate } from "@/components/wallet-topup-gate";
import { WalletBinanceTopup } from "@/components/binance-pay";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
const money = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);
export const Route = createFileRoute("/_dashboard/dashboard/carteira")({
  head: () => ({
    meta: [
      { title: "Carteira Franco | Franco Contingência" },
      { name: "description", content: "Saldo e extrato da sua Carteira Franco." },
      { property: "og:title", content: "Carteira Franco | Franco Contingência" },
      { property: "og:description", content: "Consulte saldo e movimentações da sua carteira." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WalletPage,
});
function WalletPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useCustomerPortal();
  const [amount, setAmount] = useState("500");
  if (isError && !data)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="sua carteira"
      />
    );
  if (isLoading || !data) return <Skeleton className="h-[65vh]" />;
  const latest = data.wallet[0];
  const real = latest?.real_balance_after_cents ?? 0;
  const promo = latest?.promo_balance_after_cents ?? 0;
  const deposited = data.wallet
    .filter((x) => x.entry_type === "topup" && x.real_amount_cents > 0)
    .reduce((s, x) => s + x.real_amount_cents, 0);
  const used = Math.abs(
    data.wallet
      .filter((x) => x.entry_type === "purchase" && x.real_amount_cents < 0)
      .reduce((s, x) => s + x.real_amount_cents, 0),
  );
  const amountCents = Math.round(Number(amount.replace(",", ".")) * 100);
  return (
    <>
      <DashboardPageHeader
        title="Carteira Franco"
        description="Saldo real e crédito promocional são controlados separadamente."
        action={
          <Dialog>
            <DialogTrigger asChild>
              <Button>
                <Plus />
                Adicionar saldo
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto bg-card">
              <DialogHeader>
                <DialogTitle>Adicionar saldo</DialogTitle>
                <DialogDescription>
                  O saldo entra na carteira assim que o banco confirmar o pagamento.
                </DialogDescription>
              </DialogHeader>
              <WalletTopupGate>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2">
                    {[500, 1000, 2500, 5000].map((value) => (
                      <Button
                        key={value}
                        variant={amount === String(value) ? "default" : "outline"}
                        onClick={() => setAmount(String(value))}
                      >
                        {money(value * 100)}
                      </Button>
                    ))}
                  </div>
                  <Input
                    type="number"
                    min="5"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    aria-label="Outro valor"
                  />
                  <Tabs defaultValue="pix">
                    <TabsList className="grid w-full grid-cols-2">
                      <TabsTrigger value="pix">PIX</TabsTrigger>
                      <TabsTrigger value="binance">Binance (USDT)</TabsTrigger>
                    </TabsList>
                    <TabsContent value="pix" className="mt-3">
                      <WalletPixTopup key={amountCents} amountCents={amountCents} />
                    </TabsContent>
                    <TabsContent value="binance" className="mt-3">
                      <WalletBinanceTopup key={amountCents} amountCents={amountCents} />
                    </TabsContent>
                  </Tabs>
                </div>
              </WalletTopupGate>
            </DialogContent>
          </Dialog>
        }
      />
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-border bg-surface p-6 sm:col-span-2">
          <Wallet className="size-5 text-brand-light" />
          <p className="mt-5 text-xs font-semibold uppercase text-muted-foreground">
            Saldo disponível
          </p>
          <p className="mt-2 font-display text-4xl font-semibold">{money(real + promo)}</p>
          <div className="mt-4 flex gap-4 text-xs text-muted-foreground">
            <span>Real: {money(real)}</span>
            <span>Promocional: {money(promo)}</span>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase text-muted-foreground">Total depositado</p>
          <p className="mt-3 text-xl font-semibold">{money(deposited)}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase text-muted-foreground">Total utilizado</p>
          <p className="mt-3 text-xl font-semibold">{money(used)}</p>
        </div>
      </section>
      <section className="mt-6">
        <h2 className="mb-4 font-display text-xl font-semibold">Extrato</h2>
        {data.wallet.length === 0 ? (
          <DashboardEmpty
            title="Nenhuma movimentação"
            description="Recargas, compras, bônus e estornos aparecerão aqui."
          />
        ) : (
          <div className="rounded-lg border border-border bg-surface">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Saldo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.wallet.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{new Date(item.created_at).toLocaleDateString("pt-BR")}</TableCell>
                    <TableCell>{item.description}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{item.entry_type}</Badge>
                    </TableCell>
                    <TableCell>{money(item.real_amount_cents + item.promo_amount_cents)}</TableCell>
                    <TableCell>
                      {money(item.real_balance_after_cents + item.promo_balance_after_cents)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}
