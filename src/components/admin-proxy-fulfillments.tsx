import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  adminFulfillmentAction,
  adminListFulfillments,
  adminMarkManualDelivery,
  adminOpenFulfillment,
  adminPayFulfillmentWalletQa,
  adminResumeFulfillment,
  adminSimulateQaOutcome,
} from "@/lib/proxy-fulfillment.functions";
import { adminDryRunFulfillment } from "@/lib/proxy-sync.functions";
import {
  STATE_LABEL,
  type FulfillmentAction,
  type FulfillmentState,
} from "@/lib/proxy-fulfillment";

const money = (c: number | null | undefined) =>
  c == null ? "—" : (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const QUEUES: { key: string; label: string; states: FulfillmentState[] }[] = [
  { key: "pay", label: "Pagamentos", states: ["awaiting_payment", "payment_confirmed"] },
  { key: "auth", label: "Compra autorizada", states: ["purchase_authorized"] },
  { key: "flight", label: "Enviando", states: ["purchase_in_flight"] },
  { key: "done", label: "Entregue", states: ["provisioned", "manual_delivered"] },
  { key: "unknown", label: "Resultado incerto", states: ["indeterminate"] },
  {
    key: "fail",
    label: "Falha e revisão",
    states: ["purchase_failed", "manual_review", "compensation_pending"],
  },
];

const MANUAL: Partial<
  Record<FulfillmentState, { action: FulfillmentAction; label: string; needsSupplier?: boolean }[]>
> = {
  purchase_failed: [
    { action: "send_to_review", label: "Enviar para revisão" },
    { action: "admin_compensate", label: "Marcar compensação manual" },
  ],
  indeterminate: [{ action: "send_to_review", label: "Enviar para revisão" }],
  manual_review: [
    { action: "admin_retry", label: "Autorizar nova tentativa", needsSupplier: true },
    { action: "admin_mark_provisioned", label: "Marcar como entregue", needsSupplier: true },
    { action: "admin_compensate", label: "Marcar compensação manual" },
  ],
};

export function AdminProxyFulfillments() {
  const qc = useQueryClient();
  const list = useServerFn(adminListFulfillments);
  const q = useQuery({ queryKey: ["admin-proxy-fulfillments"], queryFn: () => list() });
  const [queue, setQueue] = useState("pay");
  const [openId, setOpenId] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin-proxy-fulfillments"] });
  const openFn = useServerFn(adminOpenFulfillment);
  const payFn = useServerFn(adminPayFulfillmentWalletQa);
  const simFn = useServerFn(adminSimulateQaOutcome);
  const run = useMutation({
    mutationFn: (f: () => Promise<unknown>) => f(),
    onSuccess: () => {
      toast.success("Feito.");
      refresh();
    },
    onError: (e) => toast.error((e as Error).message),
  });

  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>;
  const d = q.data;
  const rows = d.rows.filter((r) =>
    QUEUES.find((x) => x.key === queue)!.states.includes(r.state as FulfillmentState),
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Status
          label="Compra no fornecedor"
          ok={d.gate.enabled}
          text={d.gate.enabled ? "Ligada" : "Desligada no servidor"}
        />
        <Status
          label="Renovação / automática"
          ok={d.gate.renewEnabled || d.gate.autoRenewEnabled}
          text={d.gate.renewEnabled || d.gate.autoRenewEnabled ? "Ligada" : "Desligadas"}
        />
        <Status
          label="Credencial do fornecedor"
          ok={d.tokenConfigured}
          text={d.tokenConfigured ? "Configurada" : "Ausente"}
        />
      </div>
      <div className="rounded-lg border border-border bg-surface p-4 text-sm">
        <p className="font-medium">Formas de pagamento</p>
        <ul className="mt-2 space-y-1 text-muted-foreground">
          {d.checkout.map((c) => (
            <li key={c.method}>
              <span className="font-medium text-foreground">
                {c.method === "wallet" ? "Carteira" : "PIX"}:
              </span>{" "}
              {c.ready ? "pronta" : c.blocked}
            </li>
          ))}
        </ul>
      </div>

      {d.openable.length > 0 && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-sm font-medium">Pedidos sem acompanhamento</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {d.openable.map((s) => (
              <Button
                key={s.id}
                size="sm"
                variant="outline"
                disabled={run.isPending}
                onClick={() => run.mutate(() => openFn({ data: { subscriptionId: s.id } }))}
              >
                Abrir PX-{String(s.number).padStart(6, "0")} · {money(s.total_cents)}
                {s.is_qa ? " · teste" : ""}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filas">
        {QUEUES.map((x) => {
          const n = d.rows.filter((r) => x.states.includes(r.state as FulfillmentState)).length;
          return (
            <Button
              key={x.key}
              role="tab"
              aria-selected={queue === x.key}
              size="sm"
              variant={queue === x.key ? "default" : "outline"}
              onClick={() => setQueue(x.key)}
            >
              {x.label} ({n})
            </Button>
          );
        })}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted-foreground">
          Nada nesta fila.
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="rounded-lg border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">
                    PX-{String(r.number ?? 0).padStart(6, "0")} · {r.plan_name ?? "Plano"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Venda {money(r.amount_cents)} · Custo fornecedor (só Admin){" "}
                    {r.supplier_linked ? money(r.supplier_cost_cents) : "sem vínculo"} · Tentativas{" "}
                    {r.attempt_count}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {r.is_qa && <Badge variant="outline">Teste</Badge>}
                  <Badge>{STATE_LABEL[r.state as FulfillmentState] ?? r.state}</Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setOpenId(openId === r.id ? null : r.id)}
                  >
                    {openId === r.id ? "Fechar" : "Detalhes"}
                  </Button>
                </div>
              </div>
              {openId === r.id && (
                <div className="mt-4 space-y-4 border-t border-border pt-4 text-sm">
                  <dl className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">Pagamento</dt>
                      <dd>
                        {r.payment_method ?? "—"}{" "}
                        {r.payment_reference ? `· ${r.payment_reference.slice(0, 8)}` : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Pedido no fornecedor</dt>
                      <dd>{r.supplier_order_uuid ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Último erro</dt>
                      <dd>{r.last_error ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Enviando desde</dt>
                      <dd>
                        {r.in_flight_since
                          ? new Date(r.in_flight_since).toLocaleString("pt-BR")
                          : "—"}
                      </dd>
                    </div>
                  </dl>
                  {r.state === "indeterminate" && (
                    <p className="rounded-md border border-border bg-background p-3">
                      Resultado incerto: o site não tenta de novo sozinho. Consulte o pedido no
                      painel do fornecedor antes de qualquer ação.
                    </p>
                  )}
                  <div>
                    <p className="font-medium">Eventos</p>
                    <ol className="mt-2 space-y-1 text-muted-foreground">
                      {r.events.map((e, i) => (
                        <li key={i}>
                          {new Date(e.created_at).toLocaleString("pt-BR")} ·{" "}
                          {e.from_state ? STATE_LABEL[e.from_state as FulfillmentState] : "início"}{" "}
                          → {STATE_LABEL[e.to_state as FulfillmentState] ?? e.to_state}
                          {e.reason ? ` · ${e.reason}` : ""}
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {r.is_qa && r.state === "awaiting_payment" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={run.isPending}
                        onClick={() => run.mutate(() => payFn({ data: { id: r.id } }))}
                      >
                        Simular pagamento (carteira de teste)
                      </Button>
                    )}
                    {r.is_qa &&
                      (r.state === "payment_confirmed" || r.state === "purchase_authorized") &&
                      (["success", "failure", "indeterminate"] as const).map((o) => (
                        <Button
                          key={o}
                          size="sm"
                          variant="outline"
                          disabled={run.isPending}
                          onClick={() =>
                            run.mutate(() => simFn({ data: { id: r.id, outcome: o } }))
                          }
                        >
                          Simular{" "}
                          {o === "success"
                            ? "entrega"
                            : o === "failure"
                              ? "falha"
                              : "resultado incerto"}
                        </Button>
                      ))}
                    {!r.is_qa && r.state === "purchase_authorized" && (
                      <Button size="sm" disabled title="Compra no fornecedor desligada no servidor">
                        Enviar ao fornecedor (bloqueado)
                      </Button>
                    )}
                  </div>
                  <DryRun id={r.id} />
                  {!r.is_qa && r.state === "payment_confirmed" && (
                    <Resume subscriptionId={r.subscription_id} onDone={refresh} />
                  )}
                  {!r.is_qa &&
                    [
                      "payment_confirmed",
                      "purchase_authorized",
                      "purchase_failed",
                      "indeterminate",
                      "manual_review",
                    ].includes(r.state) && <ManualDelivery id={r.id} onDone={refresh} />}
                  {MANUAL[r.state as FulfillmentState] && (
                    <ManualActions
                      id={r.id}
                      options={MANUAL[r.state as FulfillmentState]!}
                      onDone={refresh}
                    />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Status({ label, ok, text }: { label: string; ok: boolean; text: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={ok ? "font-medium text-primary" : "font-medium"}>{text}</p>
    </div>
  );
}

function ManualActions({
  id,
  options,
  onDone,
}: {
  id: string;
  options: { action: FulfillmentAction; label: string; needsSupplier?: boolean }[];
  onDone: () => void;
}) {
  const act = useServerFn(adminFulfillmentAction);
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [confirm, setConfirm] = useState<FulfillmentAction | null>(null);
  const m = useMutation({
    mutationFn: (action: FulfillmentAction) =>
      act({ data: { id, action, reason, supplierChecked: checked } }),
    onSuccess: () => {
      toast.success("Registrado na auditoria.");
      setConfirm(null);
      setReason("");
      setChecked(false);
      onDone();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <Label htmlFor={`reason-${id}`}>Motivo (obrigatório, mín. 10 caracteres)</Label>
      <Textarea
        id={`reason-${id}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
      />
      <div className="flex items-center gap-2">
        <Checkbox
          id={`chk-${id}`}
          checked={checked}
          onCheckedChange={(v) => setChecked(v === true)}
        />
        <Label htmlFor={`chk-${id}`}>Consultei este pedido no painel do fornecedor</Label>
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) =>
          confirm === o.action ? (
            <Button
              key={o.action}
              size="sm"
              variant="destructive"
              disabled={m.isPending}
              onClick={() => m.mutate(o.action)}
            >
              Confirmar: {o.label}
            </Button>
          ) : (
            <Button
              key={o.action}
              size="sm"
              variant="outline"
              disabled={reason.trim().length < 10 || (o.needsSupplier && !checked)}
              onClick={() => setConfirm(o.action)}
            >
              {o.label}
            </Button>
          ),
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Compensação é manual: nenhum estorno automático é feito.
      </p>
    </div>
  );
}

function Resume({ subscriptionId, onDone }: { subscriptionId: string; onDone: () => void }) {
  const fn = useServerFn(adminResumeFulfillment);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const m = useMutation({
    mutationFn: () => fn({ data: { subscriptionId, reason } }),
    onSuccess: (r) => {
      toast.success(
        r.delivery === "delivered"
          ? "Entrega concluída."
          : r.delivery === "queued"
            ? "Reavaliado: ainda aguardando (veja os bloqueios na simulação)."
            : "A compra falhou; pedido marcado para acompanhamento.",
      );
      setConfirm(false);
      setReason("");
      onDone();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <Label htmlFor={`resume-${subscriptionId}`}>Motivo (obrigatório, mín. 10 caracteres)</Label>
      <Textarea
        id={`resume-${subscriptionId}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
      />
      {confirm ? (
        <Button size="sm" variant="destructive" disabled={m.isPending} onClick={() => m.mutate()}>
          Confirmar: retomar entrega automática
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={reason.trim().length < 10}
          onClick={() => setConfirm(true)}
        >
          Retomar entrega automática
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Refaz a avaliação e, se estiver tudo liberado, compra no fornecedor uma única vez. Nenhuma
        cobrança nova ao cliente.
      </p>
    </div>
  );
}

function ManualDelivery({ id, onDone }: { id: string; onDone: () => void }) {
  const fn = useServerFn(adminMarkManualDelivery);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const m = useMutation({
    mutationFn: () => fn({ data: { id, reason } }),
    onSuccess: () => {
      toast.success("Entrega manual registrada e auditada.");
      setConfirm(false);
      setReason("");
      onDone();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <Label htmlFor={`manual-${id}`}>Motivo (obrigatório, mín. 10 caracteres)</Label>
      <Textarea
        id={`manual-${id}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        placeholder="Ex.: comprei os 10 proxies direto no fornecedor e entreguei ao cliente"
      />
      {confirm ? (
        <Button size="sm" variant="destructive" disabled={m.isPending} onClick={() => m.mutate()}>
          Confirmar: registrar entrega manual
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={reason.trim().length < 10}
          onClick={() => setConfirm(true)}
        >
          Registrar entrega manual
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Use quando você entregou fora da automação. Encerra o acompanhamento: nenhuma rotina tenta
        comprar de novo. Não cria credenciais nem cobra nada.
      </p>
    </div>
  );
}

function DryRun({ id }: { id: string }) {
  const fn = useServerFn(adminDryRunFulfillment);
  const m = useMutation({
    mutationFn: () => fn({ data: { id } }),
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="rounded-md border border-border bg-background p-3">
      <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => m.mutate()}>
        Simular envio ao fornecedor (sem compra)
      </Button>
      {m.data && (
        <div className="mt-3 space-y-2 text-xs">
          <p>
            <span className="text-muted-foreground">Endpoint:</span> {m.data.endpoint}
          </p>
          <p>
            <span className="text-muted-foreground">Custo fornecedor:</span>{" "}
            {m.data.supplier_cost_cents == null ? "sem dado" : money(m.data.supplier_cost_cents)}
          </p>
          {m.data.problem ? (
            <p className="text-destructive">{m.data.problem}</p>
          ) : (
            <pre className="overflow-x-auto rounded bg-surface p-2">
              {JSON.stringify(m.data.body, null, 2)}
            </pre>
          )}
          <p className="font-medium">
            {m.data.would_send ? "Pronto para enviar." : "Não seria enviado agora:"}
          </p>
          <ul className="list-disc pl-5 text-muted-foreground">
            {m.data.blocks.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
