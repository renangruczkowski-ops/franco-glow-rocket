import { createFileRoute } from "@tanstack/react-router";
import { Check, LockKeyhole, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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

export const Route = createFileRoute("/_dashboard/dashboard/premiacoes")({
  head: () => ({
    meta: [
      { title: "Pontos e premiações | Franco Contingência" },
      { name: "description", content: "Pontos Franco, conquistas e premiações da sua conta." },
      { property: "og:title", content: "Pontos e premiações | Franco Contingência" },
      { property: "og:description", content: "Acompanhe seus Pontos Franco e premiações." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AwardsPage,
});

function AwardsPage() {
  const { data, isLoading } = useCustomerPortal();
  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;
  const pointValue =
    typeof data.settings["loyalty.point_value_cents"] === "number"
      ? (data.settings["loyalty.point_value_cents"] as number)
      : 0;
  const perReal =
    typeof data.settings["loyalty.points_per_real"] === "number"
      ? (data.settings["loyalty.points_per_real"] as number)
      : 0;
  const rules =
    typeof data.settings["loyalty.rules_text"] === "string"
      ? (data.settings["loyalty.rules_text"] as string)
      : "";
  return (
    <>
      <DashboardPageHeader
        title="Pontos Franco e premiações"
        description="Seus pontos e conquistas são calculados somente com pedidos pagos."
      />
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-6 sm:col-span-2">
          <Trophy className="size-5 text-brand-light" />
          <p className="mt-5 text-xs font-semibold uppercase text-muted-foreground">
            Saldo de pontos
          </p>
          <p className="mt-2 font-display text-4xl font-semibold">{data.metrics.pointsBalance}</p>
          <p className="mt-3 text-sm text-muted-foreground">
            {pointValue > 0
              ? `Equivale a ${money(data.metrics.pointsBalance * pointValue)}`
              : "Valor de resgate ainda não configurado."}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase text-muted-foreground">Acúmulo por compra</p>
          <p className="mt-3 text-xl font-semibold">
            {perReal > 0 ? `${perReal} ponto(s) por R$ 1` : "Não configurado"}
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
        <h2 className="mb-4 font-display text-xl font-semibold">Premiações</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.milestones.map((item) => {
            const achieved = data.metrics.eligibleSpentCents >= item.threshold_cents;
            return (
              <div key={item.id} className="rounded-lg border border-border bg-surface p-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {achieved ? (
                      <Check className="size-4 text-success" />
                    ) : (
                      <LockKeyhole className="size-4 text-muted-foreground" />
                    )}
                    {money(item.threshold_cents)}
                  </span>
                  <Badge variant={achieved ? "default" : "outline"}>
                    {achieved ? "Conquistado" : "Bloqueado"}
                  </Badge>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{item.reward_description}</p>
              </div>
            );
          })}
          {data.milestones.length === 0 ? (
            <DashboardEmpty
              title="Nenhuma premiação publicada"
              description="As premiações da Franco aparecerão aqui assim que forem cadastradas."
            />
          ) : null}
        </div>
      </section>
      <section className="mt-6">
        <h2 className="mb-4 font-display text-xl font-semibold">Histórico de pontos</h2>
        {data.points.length === 0 ? (
          <DashboardEmpty
            title="Nenhum ponto registrado"
            description="Cada crédito ou débito de Pontos Franco aparecerá aqui."
          />
        ) : (
          <div className="rounded-lg border border-border bg-surface">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Pontos</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.points.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>{new Date(entry.created_at).toLocaleDateString("pt-BR")}</TableCell>
                    <TableCell>{entry.description || "—"}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{entry.kind}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {entry.points > 0 ? `+${entry.points}` : entry.points}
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
