import type { LucideIcon } from "lucide-react";
import { Clock3 } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard-shell";

export function DashboardComingSoon({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <>
      <DashboardPageHeader title={title} description={description} />
      <section className="flex min-h-72 max-w-3xl flex-col items-start justify-center rounded-lg border border-border bg-surface p-7 sm:p-10">
        <div className="flex size-12 items-center justify-center rounded-lg bg-accent text-brand-light">
          <Icon className="size-6" />
        </div>
        <p className="mt-7 inline-flex items-center gap-2 text-xs font-semibold uppercase text-brand-light">
          <Clock3 className="size-4" />
          Em breve
        </p>
        <h2 className="mt-3 font-display text-2xl font-semibold">Estamos preparando esta área</h2>
        <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
          Quando as regras forem definidas, seus dados reais aparecerão aqui. Nenhum saldo, prêmio
          ou comissão é estimado.
        </p>
      </section>
    </>
  );
}
