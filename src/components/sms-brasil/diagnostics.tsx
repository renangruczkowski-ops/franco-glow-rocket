import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getSmsDiagnostics } from "@/lib/sms-brasil.functions";
import { Button } from "@/components/ui/button";
import { SmsError } from "./shared";

export function SmsDiagnostics() {
  const get = useServerFn(getSmsDiagnostics);
  const [page, setPage] = useState(0);
  const [failuresOnly, setFailuresOnly] = useState(false);
  const records = useQuery({
    queryKey: ["sms-admin-diagnostics", page, failuresOnly],
    queryFn: () => get({ data: { page, failuresOnly } }),
    retry: false,
  });
  return (
    <section>
      <h2 className="text-lg font-bold">Diagnósticos administrativos</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Registros sanitizados; sem chaves, números, códigos SMS ou respostas do fornecedor.
      </p>
      <label className="mt-4 flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={failuresOnly}
          onChange={(event) => {
            setFailuresOnly(event.target.checked);
            setPage(0);
          }}
        />
        Somente falhas de conexão
      </label>
      {records.isPending ? (
        <p className="mt-5" role="status">
          Consultando diagnósticos…
        </p>
      ) : records.error ? (
        <div className="mt-5">
          <SmsError
            message="Não foi possível consultar os diagnósticos."
            retry={() => void records.refetch()}
          />
        </div>
      ) : (
        <>
          {!records.data?.entries.length && (
            <p className="mt-5 text-sm text-muted-foreground">
              Nenhum diagnóstico encontrado neste filtro.
            </p>
          )}
          <ul className="mt-5">
            {records.data?.entries.map((entry) => (
              <li key={entry.id} className="border-b border-border py-4 text-sm">
                <p className={entry.failed ? "font-semibold text-warning" : "font-semibold"}>
                  {entry.label}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {new Date(entry.createdAt).toLocaleString("pt-BR")}
                </p>
              </li>
            ))}
          </ul>
          <nav
            aria-label="Páginas de diagnósticos SMS"
            className="mt-5 flex flex-wrap items-center justify-between gap-3"
          >
            <Button variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </Button>
            <span className="text-sm">Página {page + 1}</span>
            <Button
              variant="outline"
              disabled={!records.data?.hasMore}
              onClick={() => setPage((p) => p + 1)}
            >
              Próxima
            </Button>
          </nav>
        </>
      )}
    </section>
  );
}
