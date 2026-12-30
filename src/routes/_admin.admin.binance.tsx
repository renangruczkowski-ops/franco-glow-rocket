import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bitcoin, Loader2, PlugZap } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getBinanceAdmin,
  saveBinanceSettings,
  testBinanceConnection,
} from "@/lib/binance.functions";

export const Route = createFileRoute("/_admin/admin/binance")({
  head: () => ({
    meta: [
      { title: "Binance Pay | Admin Franco" },
      { name: "description", content: "Pagamentos e recargas em USDT pela Binance." },
      { property: "og:title", content: "Binance Pay | Admin Franco" },
      { property: "og:description", content: "Pagamentos e recargas em USDT pela Binance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BinanceAdminPage,
});

const brl = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);
const STATUS: Record<string, string> = {
  creating: "Criando",
  pending: "Aguardando",
  paid: "Pago",
  expired: "Vencida",
  cancelled: "Cancelada",
  failed: "Falhou",
  review: "Revisão manual",
};

function BinanceAdminPage() {
  const fetchAdmin = useServerFn(getBinanceAdmin);
  const save = useServerFn(saveBinanceSettings);
  const test = useServerFn(testBinanceConnection);
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-binance"],
    queryFn: () => fetchAdmin(),
  });
  const [rate, setRate] = useState("");
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (data) {
      setRate(data.rate ? String(data.rate).replace(".", ",") : "");
      setEnabled(data.enabled);
    }
  }, [data]);
  const rateNum = Number(rate.replace(",", "."));

  const persist = useMutation({
    mutationFn: () => save({ data: { rate: rateNum, enabled } }),
    onSuccess: () => {
      toast.success("Configuração da Binance salva.");
      void qc.invalidateQueries({ queryKey: ["admin-binance"] });
      void qc.invalidateQueries({ queryKey: ["binance-info"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const probe = useMutation({
    mutationFn: () => test(),
    onSuccess: (r) => (r.ok ? toast.success(r.message) : toast.error(r.message)),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AdminSection
      eyebrow="Pagamentos"
      title="Binance Pay (USDT)"
      description="Recebimento em USDT para pedidos da loja e recargas da carteira. A confirmação sempre relê a cobrança na Binance."
      icon={Bitcoin}
    >
      {isError ? (
        <div className="mt-6">
          <QueryErrorState
            error={error}
            onRetry={() => void refetch()}
            retrying={isFetching}
            what="a configuração Binance"
          />
        </div>
      ) : isLoading || !data ? (
        <Skeleton className="mt-6 h-72 w-full" />
      ) : (
        <div className="mt-6 grid gap-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs uppercase text-muted-foreground">Chaves da API</p>
              <p className="mt-2">
                {data.configured ? (
                  <Badge>Cadastradas</Badge>
                ) : (
                  <Badge variant="outline">Pendentes</Badge>
                )}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs uppercase text-muted-foreground">No site</p>
              <p className="mt-2">
                {data.ready ? (
                  <Badge>Disponível para clientes</Badge>
                ) : (
                  <Badge variant="outline">Desligado</Badge>
                )}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs uppercase text-muted-foreground">Cotação atual</p>
              <p className="mt-2 text-lg font-semibold">
                {data.rate
                  ? `R$ ${data.rate.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
                  : "Não definida"}
              </p>
            </div>
          </div>

          <section className="rounded-lg border border-border bg-surface p-6">
            <h2 className="font-display text-xl font-semibold">Configuração</h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="grid gap-2">
                <Label className="text-xs text-muted-foreground">
                  Cotação fixa: quantos reais vale 1 USDT
                </Label>
                <Input
                  inputMode="decimal"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  placeholder="Ex.: 5,60"
                />
                <p className="text-xs text-muted-foreground">
                  O valor em USDT é arredondado para cima. A cotação usada fica gravada em cada
                  cobrança.
                </p>
              </div>
              <div className="flex items-center gap-3 pb-6">
                <Switch
                  checked={enabled}
                  onCheckedChange={setEnabled}
                  disabled={!data.configured}
                />
                <span className="text-sm">{enabled ? "Ligado" : "Desligado"}</span>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                onClick={() => persist.mutate()}
                disabled={persist.isPending || !(rateNum >= 1 && rateNum <= 100)}
              >
                {persist.isPending && <Loader2 className="animate-spin" />}Salvar
              </Button>
              <Button variant="outline" onClick={() => probe.mutate()} disabled={probe.isPending}>
                {probe.isPending ? <Loader2 className="animate-spin" /> : <PlugZap />}Testar conexão
              </Button>
            </div>
            {!data.configured && (
              <p className="mt-4 rounded-md border border-warning/40 p-3 text-sm">
                As chaves da Binance ainda não foram cadastradas. Sem elas o botão fica desligado e
                o cliente vê “ainda não liberado”.
              </p>
            )}
            <p className="mt-4 text-xs text-muted-foreground">
              Endereço do aviso automático (webhook) para cadastrar na Binance:{" "}
              <span className="font-mono text-foreground">{data.webhookUrl}</span>
            </p>
          </section>

          <section className="rounded-lg border border-border bg-surface p-6">
            <h2 className="font-display text-xl font-semibold">Últimas cobranças</h2>
            {data.payments.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">Nenhuma cobrança Binance ainda.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Data</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Valor</TableHead>
                      <TableHead>USDT</TableHead>
                      <TableHead>Cotação</TableHead>
                      <TableHead>Situação</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs">
                          {new Date(p.created_at).toLocaleString("pt-BR")}
                        </TableCell>
                        <TableCell>{p.kind === "order" ? "Pedido" : "Recarga"}</TableCell>
                        <TableCell>{brl(Number(p.brl_cents))}</TableCell>
                        <TableCell>{Number(p.usdt_amount).toFixed(2)}</TableCell>
                        <TableCell>{Number(p.rate_brl_per_usdt).toFixed(2)}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              p.status === "paid"
                                ? "default"
                                : p.status === "review" || p.status === "failed"
                                  ? "destructive"
                                  : "outline"
                            }
                          >
                            {STATUS[p.status] ?? p.status}
                          </Badge>
                          {p.failure_reason && (
                            <p className="mt-1 text-xs text-muted-foreground">{p.failure_reason}</p>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </div>
      )}
    </AdminSection>
  );
}
