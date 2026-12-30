import { Clock } from "lucide-react";
import { type SmsActivation, statusLabels } from "@/lib/sms-brasil/domain";
import { deadline } from "@/lib/sms-brasil/presentation";
import { CopyButton } from "./shared";

export function SmsActivationContent({
  activation: a,
  now,
}: {
  activation: SmsActivation;
  now: number;
}) {
  const time = deadline(a.expires_at, a.created_at, now, a.status);
  const code = a.sms_code;
  return (
    <>
      <section className="mt-8 border-y border-border py-8">
        <p className="text-sm text-muted-foreground">Número brasileiro</p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <p className="sms-phone font-mono text-3xl font-bold">{a.phone ?? "Aguardando número"}</p>
          {a.phone && <CopyButton value={a.phone} label="Copiar número brasileiro" />}
        </div>
      </section>
      <section className="py-12" aria-live="polite">
        <p className="text-sm text-muted-foreground">Código SMS</p>
        {code ? (
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <div
              className="sms-code font-mono text-3xl font-bold text-success"
              aria-label={`Código SMS: ${code}`}
            >
              {/^[a-zA-Z0-9]{1,12}$/.test(code) ? (
                <span aria-hidden="true" className="flex flex-wrap gap-2">
                  {Array.from(code).map((char, i) => (
                    <span key={i} className="sms-code-character">
                      {char}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="break-all">{code}</span>
              )}
            </div>
            <CopyButton value={code} label="Copiar código SMS" />
          </div>
        ) : (
          <div className="mt-5 flex items-center gap-3 text-sms-secondary">
            <Clock className={`size-6 shrink-0 ${a.status === "awaiting" ? "sms-wait" : ""}`} />
            <p className="text-xl font-semibold">
              {a.status === "awaiting" ? "Aguardando SMS" : statusLabels[a.status]}
            </p>
          </div>
        )}
        {a.received_at && (
          <p className="mt-4 text-xs text-muted-foreground">
            Recebido em {new Date(a.received_at).toLocaleString("pt-BR")}
          </p>
        )}
        {time && (
          <div className="mt-5 max-w-sm">
            <p className="text-sm text-warning">
              {time.seconds === 0
                ? "Prazo encerrado · aguardando confirmação do fornecedor"
                : `Prazo restante: ${time.label}`}
            </p>
            <progress
              className="sms-progress mt-3 w-full"
              max={100}
              value={time.progress}
              aria-label="Tempo restante da ativação"
            />
            {time.near && <p className="mt-2 text-xs text-warning">Prazo próximo do fim.</p>}
          </div>
        )}
      </section>
      <aside
        aria-label="Como consultar sua ativação"
        className="mb-6 rounded-lg border border-border p-5 text-sm"
      >
        <h2 className="font-semibold">Como consultar sua ativação</h2>
        <ol className="mt-3 list-inside list-decimal space-y-2 text-muted-foreground">
          <li>Confira se o serviço exibido corresponde à sua ativação.</li>
          <li>Use o botão de cópia para copiar o número completo ou o código registrado.</li>
          <li>Volte a Minhas ativações para consultar o histórico salvo.</li>
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          A leitura do registro não solicita outro número, não confirma recebimento no fornecedor e
          não altera seu saldo.
        </p>
      </aside>
    </>
  );
}
