import { SmsDiagnostics } from "./diagnostics";
import { SmsViewTabs } from "./view-tabs";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, MessageSquare, Play, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getSmsAdmin,
  saveSmsSettings,
  syncSmsCatalog,
  testSmsConnection,
} from "@/lib/sms-brasil.functions";
import { money, statusLabels, type SmsStatus } from "@/lib/sms-brasil/domain";
import { CopyButton, SmsError, StatusBadge } from "./shared";

import { activationCsv, smsReport } from "@/lib/sms-brasil/presentation";
import { SmsReportChart } from "./report-chart";

export function SmsAdmin() {
  const get = useServerFn(getSmsAdmin);
  const save = useServerFn(saveSmsSettings);
  const sync = useServerFn(syncSmsCatalog);
  const connection = useServerFn(testSmsConnection);
  const qc = useQueryClient();
  const [tab, setTab] = useState("activations");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState("");
  const [balanceUsd, setBalanceUsd] = useState<number | null>(null);
  const [connectionState, setConnectionState] = useState("Não testada");
  const [maxCost, setMaxCost] = useState("");
  const [fx, setFx] = useState("");
  const [margin, setMargin] = useState("0");
  const [allowed, setAllowed] = useState("");
  const [reason, setReason] = useState("");
  const [draft, setDraft] = useState(false);
  const [demo, setDemo] = useState<SmsStatus>("awaiting");
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search);
      setPage(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const data = useQuery({
    queryKey: ["sms-admin", page, query, status, from, to],
    queryFn: () =>
      get({
        data: {
          page,
          search: query,
          status: status as "all" | SmsStatus,
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
      }),
    retry: false,
  });
  const d = data.data;
  const rows = d?.activations ?? [];
  const report = smsReport(rows, d?.finances ?? []);
  const { revenue, cost } = report;
  async function action(kind: string) {
    if (busy) return;
    setBusy(kind);
    try {
      if (kind === "connection") {
        const result = await connection();
        setBalanceUsd(result.balanceOriginal);
        setConnectionState("Confirmada; moeda não validada");
        toast.success("Conexão confirmada, sem compra. Moeda ainda não validada.");
      }
      if (kind === "sync") await sync();
      if (kind === "save") {
        const result = await save({
          data: {
            maxCostUsd: maxCost ? Number(maxCost.replace(",", ".")) : null,
            usdBrl: fx ? Number(fx.replace(",", ".")) : null,
            minimumMarginCents: Number(margin),
            allowedServices: allowed.split(/[\s,]+/).filter(Boolean),
            reason,
          },
        });
        if (result.saved) {
          setDraft(false);
          toast.success("Regras salvas. Compras continuam bloqueadas.");
        }
      }
      await qc.invalidateQueries({ queryKey: ["sms-admin"] });
    } catch (e) {
      if (kind === "connection") setConnectionState("Não confirmada");
      toast.error(e instanceof Error ? e.message : "Operação não concluída.");
    } finally {
      setBusy("");
    }
  }
  function exportRows() {
    const csv = activationCsv(rows);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "sms-brasil-relatorio.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  if (data.isPending) return <Skeleton className="h-96" />;
  if (data.error || !d)
    return (
      <SmsError
        message="Admin SMS indisponível ou acesso não autorizado."
        retry={() => void data.refetch()}
      />
    );
  const currentMax = draft ? maxCost : (d.settings?.max_cost_usd?.toString() ?? "");
  const currentFx = draft ? fx : (d.settings?.usd_brl?.toString() ?? "");
  function edit() {
    if (draft) return;
    setMaxCost(d?.settings?.max_cost_usd?.toString() ?? "");
    setFx(d?.settings?.usd_brl?.toString() ?? "");
    setMargin(String(d?.settings?.minimum_margin_cents ?? 0));
    setAllowed(d?.settings?.allowed_services.join(", ") ?? "");
    setDraft(true);
  }
  return (
    <div className="sms-admin">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase text-sms-secondary">FRANCO / ADMINISTRAÇÃO</p>
          <h1 className="mt-2 flex items-center gap-2 text-3xl font-bold">
            <MessageSquare className="size-7 text-sms-accent" />
            SMS Brasil
          </h1>
        </div>
        <Button variant="outline" onClick={() => void data.refetch()}>
          <RefreshCw />
          Atualizar
        </Button>
      </div>
      <p className="mt-5 border-l-2 border-warning bg-warning/5 p-4 text-sm">
        Em preparação · compras e sincronização bloqueadas · demonstrações não entram no financeiro.
      </p>
      <p className="mt-3 text-xs text-muted-foreground">
        Relatórios calculados somente sobre {d.activations.length} registros carregados de{" "}
        {d.activationCount}; página de até 20 ativações, com referências financeiras vinculadas.{" "}
        {d.financeCount > d.finances.length
          ? "Referências financeiras incompletas; não use os valores como totais."
          : "Não representam totais globais quando há mais registros."}
      </p>
      <section className="grid grid-cols-2 gap-5 border-y border-border py-7 mt-6 xl:grid-cols-4">
        {[
          ["Ativações totais", d.summary?.total ?? "Não informado"],
          ["Compradores nesta página", report.buyers],
          ["Finalizadas totais", d.summary?.finished ?? "Não informado"],
          ["Aguardando totais", d.summary?.awaiting ?? "Não informado"],
          ["Faturamento registrado nesta página", money(revenue)],
          ["Custo fornecedor nesta página", cost === null ? "Não informado" : money(cost)],
          [
            "Margem estimada nesta página",
            report.margin === null ? "Não informada" : money(report.margin),
          ],
          ["Canceladas totais", d.summary?.cancelled ?? "Não informado"],
          ["Expiradas totais", d.summary?.expired ?? "Não informado"],
          [
            "Saldo fornecedor (moeda não validada)",
            balanceUsd === null ? "Não consultado" : balanceUsd.toFixed(2),
          ],
          ["Conexão", connectionState],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 text-xl font-bold">{value}</p>
          </div>
        ))}
      </section>
      <SmsViewTabs
        label="Administração SMS"
        options={[
          ["activations", "Ativações"],
          ["reports", "Relatórios"],
          ["settings", "Configurações"],
          ["logs", "Registros"],
          ["qa", "Demonstração QA"],
        ]}
        value={tab}
        onChange={setTab}
        panelId="sms-admin-panel"
      />
      <div
        id="sms-admin-panel"
        role="tabpanel"
        aria-labelledby={`sms-admin-panel-tab-${tab}`}
        tabIndex={0}
      >
        {tab === "activations" && (
          <section>
            <div className="flex flex-wrap gap-3">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Pesquisar ativação ou cliente"
                placeholder="ID, cliente ou serviço"
                className="min-w-0 flex-1 basis-60"
              />
              <select
                className="sms-select"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                }}
                aria-label="Estado da ativação"
              >
                <option value="all">Todos</option>
                {[
                  "awaiting",
                  "received",
                  "finished",
                  "cancelled",
                  "expired",
                  "review",
                  "failed",
                ].map((s) => (
                  <option key={s} value={s}>
                    {statusLabels[s as SmsStatus]}
                  </option>
                ))}
              </select>
              <Input
                type="date"
                aria-label="Data inicial"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(0);
                }}
                className="w-auto"
              />
              <Input
                type="date"
                aria-label="Data final"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(0);
                }}
                className="w-auto"
              />
              <Button variant="outline" onClick={exportRows}>
                <Download />
                Exportar
              </Button>
            </div>
            <div className="mt-5 space-y-2">
              {!rows.length && (
                <p className="border-y border-border py-12 text-center text-muted-foreground">
                  Nenhuma ativação registrada.
                </p>
              )}
              {rows.map((a) => (
                <details key={a.id} className="rounded-lg border border-border bg-surface p-4">
                  <summary className="cursor-pointer text-sm">
                    {a.service_name} · {statusLabels[a.status as SmsStatus]} ·{" "}
                    {new Date(a.created_at).toLocaleDateString("pt-BR")}
                  </summary>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt>Ativação</dt>
                      <dd className="break-all font-mono text-xs">{a.id}</dd>
                    </div>
                    <div>
                      <dt>Cliente</dt>
                      <dd className="break-all font-mono text-xs">{a.user_id}</dd>
                    </div>
                    <div>
                      <dt>Ambiente</dt>
                      <dd>{a.environment}</dd>
                    </div>
                    <div>
                      <dt>Valor</dt>
                      <dd>{money(a.price_cents)}</dd>
                    </div>
                  </dl>
                </details>
              ))}
            </div>
            <nav
              aria-label="Páginas de ativações Admin"
              className="mt-5 flex items-center justify-between gap-3"
            >
              <Button
                variant="outline"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Anterior
              </Button>
              <span className="text-sm">Página {page + 1}</span>
              <Button variant="outline" disabled={!d.hasMore} onClick={() => setPage((p) => p + 1)}>
                Próxima
              </Button>
            </nav>
          </section>
        )}
        {tab === "reports" && (
          <section className="grid gap-8 lg:grid-cols-2">
            <SmsReportChart title="Vendas diárias" rows={report.daily} />
            <SmsReportChart title="Vendas mensais" rows={report.monthly} monetary />
            <SmsReportChart title="Vendas por serviço" rows={report.services} />
            <div>
              <h2 className="text-lg font-bold">Exportar período</h2>
              <Button variant="outline" className="mt-5" onClick={exportRows}>
                <Download />
                Exportar CSV
              </Button>
              <p className="mt-3 text-xs text-muted-foreground">
                Somente registros carregados e filtros selecionados.
              </p>
            </div>
          </section>
        )}
        {tab === "settings" && (
          <section className="max-w-3xl">
            <div className="mb-6 flex flex-wrap gap-3">
              <Button
                variant="outline"
                disabled={Boolean(busy) || !d.configured}
                onClick={() => void action("connection")}
              >
                Testar conexão
              </Button>
              <Button
                variant="outline"
                disabled={Boolean(busy) || !d.configured}
                onClick={() => void action("sync")}
              >
                <RefreshCw />
                Sincronizar serviços
              </Button>
            </div>
            <p className="mb-5 text-sm text-muted-foreground">
              Fornecedor: {d.configured ? "configurado; conexão não comprovada" : "não configurado"}
              . Preço público fixo: R$ 1,00.
            </p>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="text-sm">
                Preço público (BRL)
                <Input value="1,00" readOnly aria-label="Preço público fixo" className="mt-2" />
              </label>
              <label className="text-sm">
                Custo máximo (USD)
                <Input
                  value={currentMax}
                  onFocus={edit}
                  onChange={(e) => {
                    edit();
                    setMaxCost(e.target.value);
                  }}
                  inputMode="decimal"
                  className="mt-2"
                  placeholder="Não definido"
                />
              </label>
              <label className="text-sm">
                Cotação USD → BRL
                <Input
                  value={currentFx}
                  onFocus={edit}
                  onChange={(e) => {
                    edit();
                    setFx(e.target.value);
                  }}
                  inputMode="decimal"
                  className="mt-2"
                  placeholder="Não definida"
                />
              </label>
              <label className="text-sm">
                Margem mínima (centavos)
                <Input
                  type="number"
                  min="0"
                  max="99"
                  value={draft ? margin : (d.settings?.minimum_margin_cents ?? 0)}
                  onFocus={edit}
                  onChange={(e) => {
                    edit();
                    setMargin(e.target.value);
                  }}
                  className="mt-2"
                />
              </label>
              <label className="text-sm sm:col-span-2">
                Códigos de serviços permitidos
                <Input
                  value={draft ? allowed : (d.settings?.allowed_services.join(", ") ?? "")}
                  onFocus={edit}
                  onChange={(e) => {
                    edit();
                    setAllowed(e.target.value);
                  }}
                  className="mt-2"
                  placeholder="Códigos oficiais separados por vírgula"
                />
              </label>
              <label className="text-sm sm:col-span-2">
                Motivo da alteração
                <Input
                  value={reason}
                  onFocus={edit}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={300}
                  className="mt-2"
                />
              </label>
            </div>
            <Button
              className="mt-5"
              disabled={Boolean(busy) || !draft || reason.trim().length < 5}
              onClick={() => void action("save")}
            >
              <Save />
              {busy === "save" ? "Salvando…" : "Salvar regras"}
            </Button>
            <p className="mt-4 text-xs text-muted-foreground">
              Salvar regras não habilita compras nem altera preços de outros produtos.
            </p>
          </section>
        )}
        {tab === "logs" && (
          <div>
            <SmsDiagnostics />
            <section className="mt-10">
              <h2 className="text-lg font-bold">Histórico SMS</h2>
              {!d.events.length ? (
                <p className="mt-5 text-sm text-muted-foreground">Nenhum evento registrado.</p>
              ) : (
                d.events.map((e) => (
                  <div key={e.id} className="border-b border-border py-4 text-sm">
                    <p className="font-semibold">{e.kind}</p>
                    <p className="mt-1 text-muted-foreground">{e.description}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {new Date(e.created_at).toLocaleString("pt-BR")}
                    </p>
                  </div>
                ))
              )}
            </section>
          </div>
        )}
        {tab === "qa" && (
          <section className="max-w-3xl">
            <p className="flex items-center gap-2 text-sm text-warning">
              <ShieldCheck className="size-4" />
              DEMONSTRAÇÃO QA · dados fictícios, sem compras, saldo ou armazenamento real.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {[
                ["awaiting", "Aguardar"],
                ["received", "Receber código"],
                ["finished", "Finalizar"],
                ["cancelled", "Cancelar"],
                ["expired", "Expirar"],
                ["review", "Falha / revisão"],
              ].map(([s, label]) => (
                <Button
                  key={s}
                  variant={demo === s ? "secondary" : "outline"}
                  onClick={() => setDemo(s as SmsStatus)}
                >
                  <Play />
                  {label}
                </Button>
              ))}
            </div>
            <div className="mt-6 border-y border-border py-8">
              <StatusBadge status={demo} />
              <h2 className="mt-5 text-xl font-bold">Serviço fictício QA</h2>
              <p className="mt-2 font-mono text-2xl">+55 00 00000-0000</p>
              {demo === "received" && (
                <div className="mt-6 flex items-center gap-3">
                  <span className="font-mono text-4xl text-success">123456</span>
                  <CopyButton value="123456" label="Copiar código fictício" />
                </div>
              )}
              <p className="mt-5 text-xs text-muted-foreground">
                Número não utilizável. O código não pertence a uma ativação real.
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
