import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getSmsReceipt } from "@/lib/sms-brasil.functions";
import { money } from "@/lib/sms-brasil/domain";
import { SmsError } from "./shared";

export function SmsReceipt({ id, userId }: { id: string; userId: string }) {
  const get = useServerFn(getSmsReceipt);
  const receipt = useQuery({
    queryKey: ["sms-receipt", userId, id],
    queryFn: () => get({ data: { id } }),
    retry: false,
  });
  return (
    <section aria-label="Comprovante interno SMS" className="border-y border-border py-6">
      <h2 className="font-bold">Movimentações desta ativação</h2>
      <p className="mt-2 text-xs text-muted-foreground">
        Somente registros confirmados na carteira Franco; esta consulta não movimenta saldo.
      </p>
      {receipt.isPending ? (
        <p role="status" className="mt-4 text-sm">
          Consultando registros…
        </p>
      ) : receipt.error ? (
        <div className="mt-4">
          <SmsError
            message="Não foi possível consultar as movimentações."
            retry={() => void receipt.refetch()}
          />
        </div>
      ) : (
        <>
          {receipt.data?.state !== "available" && (
            <p className="mt-4 text-sm text-muted-foreground">
              {receipt.data?.state === "incomplete"
                ? "Referência incompleta; não há comprovação de todas as movimentações."
                : "Nenhuma movimentação financeira confirmada para esta ativação."}
            </p>
          )}
          <ul className="mt-4 space-y-3">
            {receipt.data?.entries.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap justify-between gap-3 rounded-lg border border-border p-4 text-sm"
              >
                <div>
                  <p className="font-semibold">
                    {entry.kind === "purchase" ? "Compra registrada" : "Devolução registrada"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(entry.createdAt).toLocaleString("pt-BR")}
                  </p>
                  <p className="mt-1 break-all font-mono text-xs">{entry.id}</p>
                </div>
                <span className="font-semibold">{money(entry.amountCents)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
