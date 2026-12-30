import { createFileRoute } from "@tanstack/react-router";
import { Check, LockKeyhole } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/query-state";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { useCustomerPortal } from "@/lib/use-customer-portal";

const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
export const Route = createFileRoute("/_dashboard/dashboard/beneficios")({
  head: () => ({
    meta: [
      { title: "Meus benefícios | Franco Contingência" },
      { name: "description", content: "Nível, progresso e benefícios da sua conta." },
      { property: "og:title", content: "Meus benefícios | Franco Contingência" },
      { property: "og:description", content: "Acompanhe seus benefícios Franco." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BenefitsPage,
});
function BenefitsPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useCustomerPortal();
  if (isError && !data)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="seus benefícios"
      />
    );
  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;
  const { metrics, benefits, milestones } = data;
  const current = metrics.currentTier;
  const next = metrics.nextTier;
  const progress = next
    ? Math.min(100, (metrics.eligibleSpentCents / next.threshold_cents) * 100)
    : 100;
  const activeBenefits = current ? benefits.filter((item) => item.tier_id === current.id) : [];
  return (
    <>
      <DashboardPageHeader
        title="Central de benefícios"
        description="Progresso calculado somente com compras pagas e elegíveis."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr]">
        <section className="rounded-lg border border-border bg-surface p-6">
          <p className="text-xs font-semibold uppercase text-brand-light">Meu nível</p>
          <h2 className="mt-2 font-display text-3xl font-semibold">
            {current?.name ?? "Sem nível"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Total elegível: {money(metrics.eligibleSpentCents)}
          </p>
          <Progress value={progress} className="mt-6 h-3" />
          <p className="mt-3 text-sm text-muted-foreground">
            {next
              ? `Próximo nível: ${next.name} em ${money(next.threshold_cents)}`
              : "Você alcançou o maior nível ativo."}
          </p>
        </section>
        <section className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-xl font-semibold">Benefícios ativos</h2>
          <div className="mt-4 space-y-3">
            {activeBenefits.length ? (
              activeBenefits.map((item) => (
                <div key={item.id} className="flex gap-3 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                  <div>
                    <p className="font-medium">{item.name}</p>
                    <p className="text-muted-foreground">{item.description}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum benefício ativo ainda.</p>
            )}
          </div>
        </section>
      </div>
      <section className="mt-6">
        <h2 className="mb-4 font-display text-xl font-semibold">Próximas recompensas</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {milestones.map((item) => {
            const achieved = metrics.eligibleSpentCents >= item.threshold_cents;
            return (
              <div key={item.id} className="rounded-lg border border-border bg-surface p-5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {achieved ? (
                    <Check className="size-4 text-success" />
                  ) : (
                    <LockKeyhole className="size-4 text-muted-foreground" />
                  )}
                  {money(item.threshold_cents)}
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{item.reward_description}</p>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
