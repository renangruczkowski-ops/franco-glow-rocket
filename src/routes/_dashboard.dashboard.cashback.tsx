import { createFileRoute } from "@tanstack/react-router";
import { BadgePercent } from "lucide-react";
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

const money = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

export const Route = createFileRoute("/_dashboard/dashboard/cashback")({
  head: () => ({
    meta: [
      { title: "Cashback | Franco Contingência" },
      { name: "description", content: "Cashback creditado na sua conta Franco." },
      { property: "og:title", content: "Cashback | Franco Contingência" },
      { property: "og:description", content: "Acompanhe o cashback das suas compras." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CashbackPage,
});

function CashbackPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useCustomerPortal();
  if (isError && !data)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="seu cashback"
      />
    );
  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;
  const enabled = data.settings["cashback.enabled"] === true;
  const rules =
    typeof data.settings["cashback.rules_text"] === "string"
      ? (data.settings["cashback.rules_text"] as string)
      : "";
  const percents = (data.settings["cashback.percent_by_tier"] ?? {}) as Record<string, number>;
  const tierPercent = data.metrics.currentTier
    ? (percents[data.metrics.currentTier.name] ?? percents[data.metrics.currentTier.id])
    : undefined;
  return (
    <>
      <DashboardPageHeader
        title="Cashback"
        description="Todo cashback é creditado como saldo promocional após a confirmação do pagamento."
      />
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-6 sm:col-span-2">
          <BadgePercent className="size-5 text-brand-light" />
          <p className="mt-5 text-xs font-semibold uppercase text-muted-foreground">
            Cashback acumulado
          </p>
          <p className="mt-2 font-display text-4xl font-semibold">
            {money(data.metrics.cashbackEarnedCents)}
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            {enabled ? "Programa ativo." : "Programa ainda não configurado."}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase text-muted-foreground">Seu percentual</p>
          <p className="mt-3 text-xl font-semibold">
            {enabled && typeof tierPercent === "number" ? `${tierPercent}%` : "Não configurado"}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Nível {data.metrics.currentTier?.name ?? "—"}
          </p>
        </div>
      </section>
      {rules ? (
        <p className="mt-5 rounded-lg border border-border bg-surface p-5 text-sm text-muted-foreground">
          {rules}
        </p>
      ) : null}
      <section className="mt-6">
        <h2 className="mb-4 font-display text-xl font-semibold">Histórico de cashback</h2>
        {data.cashback.length === 0 ? (
          <DashboardEmpty
            title="Nenhum cashback creditado"
            description="Quando o programa estiver ativo, cada crédito aparecerá aqui com o pedido de origem."
          />
        ) : (
          <div className="rounded-lg border border-border bg-surface">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Validade</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.cashback.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>{new Date(entry.created_at).toLocaleDateString("pt-BR")}</TableCell>
                    <TableCell>{entry.description}</TableCell>
                    <TableCell>
                      {money(entry.promo_amount_cents + entry.real_amount_cents)}
                    </TableCell>
                    <TableCell>
                      {entry.promotional_expires_at ? (
                        <Badge variant="outline">
                          {new Date(entry.promotional_expires_at).toLocaleDateString("pt-BR")}
                        </Badge>
                      ) : (
                        "—"
                      )}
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
