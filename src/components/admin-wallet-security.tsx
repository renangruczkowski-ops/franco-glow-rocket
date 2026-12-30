import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  listPendingTopups,
  listSecurityAlerts,
  resolveSecurityAlert,
  reviewTopup,
  runAttackSuite,
} from "@/lib/wallet-review.functions";

const money = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);
const statusLabel: Record<string, string> = {
  awaiting_review: "Em análise",
  confirmed: "Liberada",
  rejected: "Recusada",
};

export function TopupReviewPanel() {
  const qc = useQueryClient();
  const fetchAll = useServerFn(listPendingTopups);
  const review = useServerFn(reviewTopup);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-topups"],
    queryFn: () => fetchAll(),
  });
  const mutation = useMutation({
    mutationFn: (p: { topupId: string; decision: "approve" | "reject"; note: string }) =>
      review({ data: p }),
    onSuccess: (r) => {
      toast.success(
        r.result === "needs_second"
          ? "Primeira aprovação registrada. Falta o segundo aprovador."
          : r.result === "rejected"
            ? "Recarga recusada."
            : "Saldo liberado.",
      );
      void qc.invalidateQueries({ queryKey: ["admin-topups"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (isError)
    return <p className="text-sm text-destructive">Não foi possível carregar as recargas.</p>;
  if (isLoading || !data) return <Skeleton className="h-48 w-full" />;
  const pending = data.topups.filter((t) => t.status === "awaiting_review");
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-surface p-4 text-sm">
        <p className="font-semibold">Recargas de saldo — crédito automático</p>
        <p className="mt-1 text-muted-foreground">
          Recarga paga e confirmada pelo banco entra sozinha na carteira. Aqui só aparecem recargas
          retidas (por exemplo, conta bloqueada). A primeira recarga de cliente novo é liberada em
          Clientes → Liberar recarga.
        </p>
        {!data.isApprover ? (
          <p className="mt-2 text-destructive">Seu usuário não está na lista de aprovadores.</p>
        ) : null}
        {!data.mfaOk ? (
          <p className="mt-2 text-destructive">
            Para liberar saldo é obrigatório entrar com o código do autenticador.{" "}
            <Link to="/dashboard/seguranca" className="underline">
              Ativar verificação em 2 etapas
            </Link>
          </p>
        ) : null}
      </div>
      {pending.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma recarga aguardando análise.</p>
      ) : (
        pending.map((t) => (
          <div key={t.id} className="rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">
                  {money(t.amount_cents)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    recebido {money(t.received_cents ?? 0)}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {t.email ?? t.user_id} · pagamento {t.provider_payment_id ?? "—"} ·{" "}
                  {t.environment === "sandbox" ? "teste" : "real"} · confirmado pelo banco{" "}
                  {t.provider_confirmed_at
                    ? new Date(t.provider_confirmed_at).toLocaleString("pt-BR")
                    : "—"}
                </p>
                {t.first_approver ? (
                  <p className="text-xs text-primary">
                    1ª aprovação feita — aguardando segundo aprovador
                  </p>
                ) : null}
              </div>
              {t.accountStatus === "blocked" ? (
                <Badge variant="destructive">Conta travada</Badge>
              ) : (
                <Badge variant="outline">Em análise</Badge>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Input
                className="max-w-sm"
                placeholder="Observação / motivo"
                value={notes[t.id] ?? ""}
                onChange={(e) => setNotes({ ...notes, [t.id]: e.target.value })}
              />
              <Button
                size="sm"
                disabled={mutation.isPending || !data.mfaOk}
                onClick={() =>
                  mutation.mutate({ topupId: t.id, decision: "approve", note: notes[t.id] ?? "" })
                }
              >
                Liberar saldo
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={mutation.isPending || !data.mfaOk}
                onClick={() =>
                  mutation.mutate({ topupId: t.id, decision: "reject", note: notes[t.id] ?? "" })
                }
              >
                Recusar
              </Button>
            </div>
          </div>
        ))
      )}
      <div>
        <p className="text-sm font-semibold">Histórico</p>
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          {data.topups
            .filter((t) => t.status !== "awaiting_review")
            .slice(0, 20)
            .map((t) => (
              <li key={t.id}>
                {new Date(t.reviewed_at ?? t.created_at).toLocaleString("pt-BR")} · {t.email} ·{" "}
                {money(t.amount_cents)} · {statusLabel[t.status]}
                {t.review_note ? ` · ${t.review_note}` : ""}
              </li>
            ))}
        </ul>
      </div>
    </div>
  );
}

export function SecurityAlertsPanel() {
  const qc = useQueryClient();
  const fetchAlerts = useServerFn(listSecurityAlerts);
  const resolve = useServerFn(resolveSecurityAlert);
  const attack = useServerFn(runAttackSuite);
  const [note, setNote] = useState<Record<string, string>>({});
  const { data, isLoading } = useQuery({
    queryKey: ["security-alerts"],
    queryFn: () => fetchAlerts(),
  });
  const resolveM = useMutation({
    mutationFn: (p: { alertId: string; unfreeze: boolean; note: string }) => resolve({ data: p }),
    onSuccess: () => {
      toast.success("Alerta resolvido.");
      void qc.invalidateQueries({ queryKey: ["security-alerts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const attackM = useMutation({
    mutationFn: () => attack(),
    onError: (e: Error) => toast.error(e.message),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["security-alerts"] }),
  });
  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">Robô de ataque</p>
            <p className="text-sm text-muted-foreground">
              Tenta as fraudes de saldo conhecidas numa conta de teste. Tudo é desfeito ao final.
            </p>
          </div>
          <Button onClick={() => attackM.mutate()} disabled={attackM.isPending}>
            {attackM.isPending ? "Atacando..." : "Rodar teste de ataque"}
          </Button>
        </div>
        {attackM.data ? (
          <div className="mt-4 space-y-2 text-sm">
            {attackM.data.results.map((r) => (
              <p key={r.attack}>
                <Badge variant={r.blocked ? "default" : "destructive"}>
                  {r.blocked ? "Bloqueado" : "FALHOU"}
                </Badge>{" "}
                {r.attack} <span className="text-xs text-muted-foreground">— {r.detail}</span>
              </p>
            ))}
            <p className="text-xs text-muted-foreground">
              Conferência de saldos: {attackM.data.mismatches} divergência(s) nova(s).
            </p>
            {attackM.data.report ? (
              <p className="whitespace-pre-line rounded-md border border-border bg-background p-3">
                {attackM.data.report}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <div>
        <p className="font-semibold">Alertas</p>
        {isLoading ? (
          <Skeleton className="mt-2 h-24" />
        ) : (data ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum alerta.</p>
        ) : (
          <div className="mt-2 space-y-2">
            {(data ?? []).map((a) => (
              <div key={a.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={a.severity === "critical" ? "destructive" : "outline"}>
                    {a.severity === "critical" ? "URGENTE" : "Atenção"}
                  </Badge>
                  <span className="font-medium">{a.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {a.email ?? ""} · {new Date(a.created_at).toLocaleString("pt-BR")}
                  </span>
                  {a.accountStatus === "blocked" ? (
                    <Badge variant="destructive">Conta travada</Badge>
                  ) : null}
                  {a.status === "resolved" ? <Badge variant="secondary">Resolvido</Badge> : null}
                </div>
                {a.status === "open" ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input
                      className="max-w-sm"
                      placeholder="O que foi verificado"
                      value={note[a.id] ?? ""}
                      onChange={(e) => setNote({ ...note, [a.id]: e.target.value })}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={resolveM.isPending}
                      onClick={() =>
                        resolveM.mutate({ alertId: a.id, unfreeze: false, note: note[a.id] ?? "" })
                      }
                    >
                      Resolver (manter travada)
                    </Button>
                    <Button
                      size="sm"
                      disabled={resolveM.isPending}
                      onClick={() =>
                        resolveM.mutate({ alertId: a.id, unfreeze: true, note: note[a.id] ?? "" })
                      }
                    >
                      Resolver e destravar
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
