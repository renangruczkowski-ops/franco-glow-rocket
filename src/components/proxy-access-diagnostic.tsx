import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getProxyAccessDiagnostic } from "@/lib/proxy.functions";

/** Mostra, sem dados sigilosos, por que a sessão atual foi liberada ou bloqueada na prévia Proxy. */
export function ProxyAccessDiagnostic() {
  const run = useServerFn(getProxyAccessDiagnostic);
  const q = useQuery({
    queryKey: ["proxy-access-diagnostic"],
    queryFn: () => run(),
    staleTime: 0,
    retry: 0,
  });
  return (
    <section className="rounded-xl border border-border bg-surface p-5 text-left">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">
            Diagnóstico de acesso à Proxy (esta sessão)
          </h2>
          <p className="text-xs text-muted-foreground">
            Versão servida: {q.data?.build ?? "—"} ·{" "}
            {q.data ? new Date(q.data.checkedAt).toLocaleString("pt-BR") : ""}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>
          <RefreshCw className="mr-1 size-4" />
          Conferir
        </Button>
      </div>
      {q.isError && (
        <p className="mt-4 text-sm text-destructive">
          Falha ao consultar o servidor: a sessão não foi reconhecida (entre novamente).
        </p>
      )}
      <ul className="mt-4 grid gap-2">
        {(q.data?.steps ?? []).map((s) => (
          <li key={s.label} className="flex items-start gap-2 text-sm">
            {s.ok ? (
              <CheckCircle2 className="mt-0.5 size-4 text-success" />
            ) : (
              <XCircle className="mt-0.5 size-4 text-destructive" />
            )}
            <span>
              <strong>{s.label}:</strong> <span className="text-muted-foreground">{s.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
