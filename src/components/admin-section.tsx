import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function AdminSection({
  eyebrow,
  title,
  description,
  icon: Icon,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  children?: React.ReactNode;
}) {
  return (
    <>
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase text-brand-light">{eyebrow}</p>
          <h1 className="mt-2 truncate font-display text-3xl font-semibold sm:text-4xl">{title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
        </div>
        <div className="grid size-11 shrink-0 place-items-center rounded-md border border-border bg-surface">
          <Icon className="size-5 text-brand-light" />
        </div>
      </header>
      {children ?? (
        <div className="mt-8 rounded-lg border border-dashed border-border bg-surface p-8">
          <Badge variant="outline">Não configurado</Badge>
          <p className="mt-4 text-sm text-muted-foreground">
            Este módulo está protegido e pronto para receber a operação real, sem dados simulados.
          </p>
        </div>
      )}
    </>
  );
}
