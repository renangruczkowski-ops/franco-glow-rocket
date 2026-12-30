import { AlertTriangle, PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function CatalogLoading({
  count = 6,
  className = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3",
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div role="status" aria-label="Carregando produtos" className={className}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className="h-56 rounded-xl" />
      ))}
    </div>
  );
}

export function CatalogError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-xl border border-border bg-surface px-6 py-14 text-center"
    >
      <AlertTriangle className="size-8 text-warning" />
      <p className="font-display text-lg font-semibold">Não foi possível carregar os produtos</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        Verifique sua conexão e tente novamente em instantes.
      </p>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </div>
  );
}

export function CatalogEmpty({
  message = "Nenhum produto disponível no momento.",
}: {
  message?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-20 text-center text-muted-foreground">
      <PackageSearch className="size-8" />
      <p>{message}</p>
    </div>
  );
}
