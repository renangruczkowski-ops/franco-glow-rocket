import { AlertTriangle, Lock, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isAccessDenied } from "@/lib/query-errors";

/** Estado de falha de consulta: acesso negado (sem nova tentativa) ou erro com "Tentar novamente". */
export function QueryErrorState({
  error,
  onRetry,
  retrying,
  what,
}: {
  error: unknown;
  onRetry: () => void;
  retrying?: boolean;
  what: string;
}) {
  if (isAccessDenied(error)) {
    return (
      <p
        role="alert"
        className="flex items-center gap-2 rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground"
      >
        <Lock className="size-4 shrink-0" />
        Seu perfil não tem permissão para ver {what}.
      </p>
    );
  }
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm"
    >
      <p className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0 text-destructive" />
        Não foi possível carregar {what}. Nenhum valor foi exibido como zero.
      </p>
      <Button size="sm" variant="outline" onClick={onRetry} disabled={retrying}>
        <RotateCcw className="mr-2 size-4" />
        {retrying ? "Tentando…" : "Tentar novamente"}
      </Button>
    </div>
  );
}
