import { SupplierSettingsCard } from "@/components/admin-supplier-panel";
import { createFileRoute } from "@tanstack/react-router";
import { tabSearch } from "@/lib/admin-tabs";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CircleDollarSign, Download, Loader2 } from "lucide-react";
import { StatCard, financeGroups } from "@/components/finance-stats";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { LegacyWalletHistory } from "@/components/admin-legacy-history";
import { AdminCrud, brl } from "@/components/admin-crud";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/query-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { adjustWallet, listWalletLedger } from "@/lib/admin-records.functions";
import { listCustomers } from "@/lib/admin-modules.functions";
import { exportWalletCsv, getFinanceOverview } from "@/lib/admin-finance.functions";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TopupReviewPanel } from "@/components/admin-wallet-security";
import { WalletCreditConfirm } from "@/components/wallet-credit-confirm";
import { RealCreditPanel } from "@/components/real-credit-panel";

export const Route = createFileRoute("/_admin/admin/financeiro")({
  head: () => ({
    meta: [
      { title: "Financeiro | Admin Franco" },
      { name: "description", content: "Carteira, cupons, fidelidade e pagamentos." },
      { property: "og:title", content: "Financeiro | Admin Franco" },
      { property: "og:description", content: "Carteira, cupons, fidelidade e pagamentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: tabSearch,
  component: FinancePage,
});

function FinancePage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setTab = (value: string) => {
    void navigate({ to: ".", search: { tab: value } });
  };
  return (
    <AdminSection
      eyebrow="Valores"
      title="Financeiro e fidelidade"
      description="Carteira, cupons, campanhas, níveis e recompensas. Todos os cálculos e lançamentos acontecem no servidor, com auditoria."
      icon={CircleDollarSign}
    >
      <Tabs value={tab || "visao"} onValueChange={setTab} className="mt-8">
        <TabsList className="fin-tabs flex-wrap justify-start">
          <TabsTrigger value="visao">Visão geral</TabsTrigger>
          <TabsTrigger value="recargas">Recargas em análise</TabsTrigger>
          <TabsTrigger value="carteira">Carteira</TabsTrigger>
          <TabsTrigger value="cupons">Cupons</TabsTrigger>
          <TabsTrigger value="campanhas">Campanhas de bônus</TabsTrigger>
          <TabsTrigger value="niveis">Níveis</TabsTrigger>
          <TabsTrigger value="beneficios">Benefícios</TabsTrigger>
          <TabsTrigger value="premios">Premiações</TabsTrigger>
          <TabsTrigger value="pagamentos">Pagamentos</TabsTrigger>
        </TabsList>

        <TabsContent value="visao" className="mt-6">
          <FinanceOverview />
        </TabsContent>
        <TabsContent value="recargas" className="mt-6">
          <TopupReviewPanel />
        </TabsContent>
        <TabsContent value="carteira" className="mt-6">
          <WalletPanel />
          <LegacyWalletHistory />
        </TabsContent>
        <TabsContent value="cupons" className="mt-6">
          <SupplierSettingsCard />
          <AdminCrud
            table="coupons"
            searchKeys={["code", "description"]}
            columns={[
              { key: "code", label: "Código" },
              { key: "discount_kind", label: "Tipo", kind: "badge" },
              { key: "discount_value", label: "Valor" },
              { key: "minimum_order_cents", label: "Pedido mínimo", kind: "money" },
              { key: "expires_at", label: "Expira", kind: "date" },
              { key: "active", label: "Ativo", kind: "bool" },
            ]}
            fields={[
              { key: "code", label: "Código", type: "text" },
              {
                key: "discount_kind",
                label: "Tipo de desconto",
                type: "select",
                options: [
                  { value: "percentage", label: "Percentual (basis points)" },
                  { value: "fixed", label: "Valor fixo (centavos)" },
                ],
              },
              {
                key: "discount_value",
                label: "Valor do desconto",
                type: "number",
                help: "Percentual em basis points (1000 = 10%) ou valor fixo em centavos.",
              },
              { key: "minimum_order_cents", label: "Pedido mínimo (R$)", type: "money" },
              { key: "maximum_discount_cents", label: "Desconto máximo (R$)", type: "money" },
              { key: "max_uses", label: "Usos totais", type: "number" },
              { key: "max_uses_per_user", label: "Usos por cliente", type: "number" },
              { key: "starts_at", label: "Início", type: "datetime" },
              { key: "expires_at", label: "Expiração", type: "datetime" },
              { key: "active", label: "Ativo", type: "switch" },
              { key: "description", label: "Descrição", type: "textarea" },
            ]}
          />
        </TabsContent>
        <TabsContent value="campanhas" className="mt-6">
          <AdminCrud
            table="wallet_bonus_campaigns"
            searchKeys={["name", "description"]}
            columns={[
              { key: "name", label: "Campanha" },
              { key: "bonus_basis_points", label: "Bônus (bps)" },
              { key: "fixed_bonus_cents", label: "Bônus fixo", kind: "money" },
              { key: "minimum_deposit_cents", label: "Recarga mínima", kind: "money" },
              { key: "active", label: "Ativa", kind: "bool" },
            ]}
            fields={[
              { key: "name", label: "Nome", type: "text" },
              {
                key: "bonus_basis_points",
                label: "Bônus em basis points",
                type: "number",
                help: "1000 = 10% de bônus.",
              },
              { key: "fixed_bonus_cents", label: "Bônus fixo (R$)", type: "money" },
              { key: "minimum_deposit_cents", label: "Recarga mínima (R$)", type: "money" },
              { key: "maximum_bonus_cents", label: "Bônus máximo (R$)", type: "money" },
              { key: "valid_from", label: "Válida de", type: "datetime" },
              { key: "valid_until", label: "Válida até", type: "datetime" },
              { key: "active", label: "Ativa", type: "switch" },
              { key: "description", label: "Descrição", type: "textarea" },
              { key: "terms", label: "Regras", type: "textarea" },
            ]}
          />
        </TabsContent>
        <TabsContent value="niveis" className="mt-6">
          <AdminCrud
            table="benefit_tiers"
            searchKeys={["name", "description"]}
            columns={[
              { key: "name", label: "Nível" },
              { key: "threshold_cents", label: "A partir de", kind: "money" },
              { key: "sort_order", label: "Ordem" },
              { key: "active", label: "Ativo", kind: "bool" },
            ]}
            fields={[
              { key: "name", label: "Nome", type: "text" },
              { key: "threshold_cents", label: "Valor mínimo acumulado (R$)", type: "money" },
              { key: "color_token", label: "Token de cor", type: "text" },
              { key: "image_url", label: "Imagem (URL)", type: "text" },
              { key: "sort_order", label: "Ordem", type: "number" },
              { key: "active", label: "Ativo", type: "switch" },
              { key: "description", label: "Descrição", type: "textarea" },
            ]}
          />
        </TabsContent>
        <TabsContent value="beneficios" className="mt-6">
          <AdminCrud
            table="tier_benefits"
            searchKeys={["name", "description"]}
            columns={[
              { key: "name", label: "Benefício" },
              { key: "discount_basis_points", label: "Desconto (bps)" },
              { key: "reward_name", label: "Recompensa" },
              { key: "sort_order", label: "Ordem" },
              { key: "active", label: "Ativo", kind: "bool" },
            ]}
            fields={[
              {
                key: "tier_id",
                label: "ID do nível",
                type: "text",
                help: "Copie o identificador na aba Níveis.",
              },
              { key: "name", label: "Nome", type: "text" },
              { key: "reward_name", label: "Recompensa", type: "text" },
              { key: "discount_basis_points", label: "Desconto em basis points", type: "number" },
              { key: "eligibility_group", label: "Grupo de elegibilidade", type: "text" },
              { key: "sort_order", label: "Ordem", type: "number" },
              { key: "active", label: "Ativo", type: "switch" },
              { key: "description", label: "Descrição", type: "textarea" },
            ]}
          />
        </TabsContent>
        <TabsContent value="premios" className="mt-6">
          <AdminCrud
            table="benefit_milestones"
            searchKeys={["name", "reward_description"]}
            columns={[
              { key: "name", label: "Marco" },
              { key: "threshold_cents", label: "Meta", kind: "money" },
              { key: "sort_order", label: "Ordem" },
              { key: "active", label: "Ativo", kind: "bool" },
            ]}
            fields={[
              { key: "name", label: "Nome", type: "text" },
              { key: "threshold_cents", label: "Meta acumulada (R$)", type: "money" },
              { key: "image_url", label: "Imagem (URL)", type: "text" },
              { key: "sort_order", label: "Ordem", type: "number" },
              { key: "active", label: "Ativo", type: "switch" },
              { key: "reward_description", label: "Descrição da recompensa", type: "textarea" },
            ]}
          />
        </TabsContent>
        <TabsContent value="pagamentos" className="mt-6">
          <p className="mb-4 text-sm text-muted-foreground">
            Os gateways só ficam realmente ativos quando as credenciais oficiais forem cadastradas.
            Enquanto isso, mantenha “Gateway configurado” desligado.
          </p>
          <AdminCrud
            table="payment_methods"
            searchKeys={["name", "code"]}
            allowDelete={false}
            columns={[
              { key: "name", label: "Meio" },
              { key: "code", label: "Código", kind: "badge" },
              { key: "enabled", label: "Habilitado", kind: "bool" },
              { key: "gateway_configured", label: "Gateway configurado", kind: "bool" },
              { key: "minimum_cents", label: "Mínimo", kind: "money" },
            ]}
            fields={[
              { key: "name", label: "Nome", type: "text" },
              { key: "code", label: "Código", type: "text" },
              { key: "enabled", label: "Habilitado na loja", type: "switch" },
              { key: "gateway_configured", label: "Gateway configurado", type: "switch" },
              { key: "minimum_cents", label: "Valor mínimo (R$)", type: "money" },
              { key: "maximum_cents", label: "Valor máximo (R$)", type: "money" },
              { key: "sort_order", label: "Ordem", type: "number" },
            ]}
          />
        </TabsContent>
      </Tabs>
    </AdminSection>
  );
}

function FinanceOverview() {
  const fetchOverview = useServerFn(getFinanceOverview);
  const exportCsv = useServerFn(exportWalletCsv);
  const [days, setDays] = useState(30);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-finance-overview", days],
    queryFn: () => fetchOverview({ data: { days } }),
  });
  const download = useMutation({
    mutationFn: () => exportCsv(),
    onSuccess: (result) => {
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "carteira-franco.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`${result.rows} lançamento(s) exportado(s).`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="o painel financeiro"
      />
    );
  if (isLoading || !data)
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-2xl" />
        ))}
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="fin-panel flex flex-wrap items-center gap-3 p-3">
        <select
          aria-label="Período"
          className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm sm:w-auto"
          value={days}
          onChange={(event) => setDays(Number(event.target.value))}
        >
          <option value={7}>Últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
        </select>
        <Button
          variant="outline"
          className="fin-btn w-full sm:w-auto"
          onClick={() => download.mutate()}
          disabled={download.isPending}
        >
          {download.isPending ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            <Download className="mr-2 size-4" />
          )}
          {download.isPending ? "Exportando..." : "Exportar carteira (CSV)"}
        </Button>
        <span className="text-xs text-muted-foreground">
          Só pedidos reais de Produção com pagamento confirmado; compras de teste ficam de fora.
        </span>
      </div>
      {financeGroups(data).map((group) => (
        <section key={group.id} className="fin-panel">
          <header className="fin-head px-4 py-3">
            <h3 className="font-semibold">{group.title}</h3>
            <p className="text-xs text-muted-foreground">{group.scope}</p>
          </header>
          <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-3">
            {group.items.map((item) => (
              <StatCard key={item.label} item={item} />
            ))}
          </div>
        </section>
      ))}
      <section className="fin-panel">
        <header className="fin-head px-4 py-3">
          <h3 className="font-semibold">Receita por dia</h3>
          <p className="text-xs text-muted-foreground">Últimos {days} dias</p>
        </header>
        {data.series.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Sem receita confirmada no período.</p>
        ) : (
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    color: "var(--foreground)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="valor"
                  stroke="var(--brand)"
                  fill="var(--brand)"
                  fillOpacity={0.15}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}

function WalletPanel() {
  const fetchLedger = useServerFn(listWalletLedger);
  const fetchCustomers = useServerFn(listCustomers);
  const adjust = useServerFn(adjustWallet);
  const queryClient = useQueryClient();
  const [ledgerPage, setLedgerPage] = useState(1);
  const {
    data: ledgerData,
    isLoading,
    isError: ledgerError,
    error: ledgerErr,
    refetch: refetchLedger,
    isFetching: ledgerFetching,
  } = useQuery({
    queryKey: ["admin-wallet-ledger", ledgerPage],
    queryFn: () => fetchLedger({ data: { page: ledgerPage } }),
  });
  const ledger = ledgerData?.rows;
  const ledgerTotal = ledgerData?.total ?? 0;
  const ledgerPages = Math.max(1, Math.ceil(ledgerTotal / (ledgerData?.pageSize ?? 200)));
  const { data: customers } = useQuery({
    queryKey: ["admin-customers"],
    queryFn: () => fetchCustomers(),
  });
  const [userId, setUserId] = useState("");
  const [real, setReal] = useState("0");
  const [promo, setPromo] = useState("0");
  const [reason, setReason] = useState("");
  const [environment, setEnvironment] = useState<"production" | "sandbox">("sandbox");
  // Uma solicitação = uma chave; duplo clique reaproveita a mesma chave.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  const [confirmOpen, setConfirmOpen] = useState(false);
  const run = useMutation({
    mutationFn: () =>
      adjust({
        data: {
          requestId,
          userId,
          realCents: Math.round(Number(String(real).replace(",", ".")) * 100) || 0,
          promoCents: Math.round(Number(String(promo).replace(",", ".")) * 100) || 0,
          reason: reason.trim(),
          environment,
        },
      }),
    onSuccess: () => {
      setConfirmOpen(false);
      toast.success(
        environment === "sandbox"
          ? "Crédito de teste realizado com sucesso."
          : "Lançamento registrado com auditoria.",
      );
      setRequestId(crypto.randomUUID());
      setReal("0");
      setPromo("0");
      setReason("");
      void queryClient.invalidateQueries({ queryKey: ["admin-wallet-ledger"] });
    },
    onError: (cause: Error) => toast.error(cause.message),
  });

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] [&>*]:min-w-0">
      <section className="fin-panel p-6">
        <h2 className="font-display text-xl font-semibold">Adicionar ou remover saldo</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Use valores negativos para remover. O motivo é obrigatório e fica registrado na auditoria.
        </p>
        <div className="mt-5 grid gap-4">
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">Cliente</Label>
            <select
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
            >
              <option value="">Selecione o cliente</option>
              {(customers ?? []).map((person) => (
                <option key={person.user_id} value={person.user_id}>
                  {person.username} — {person.email}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">Ambiente</Label>
            <select
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              value={environment}
              onChange={(event) => setEnvironment(event.target.value as "production" | "sandbox")}
            >
              <option value="sandbox">Teste (sandbox) — não afeta a operação real</option>
              <option value="production">Produção — altera o saldo real do cliente</option>
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label className="text-xs text-muted-foreground">Saldo real (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={real}
                onChange={(event) => setReal(event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label className="text-xs text-muted-foreground">Saldo promocional (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={promo}
                onChange={(event) => setPromo(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">Motivo (mínimo de 8 caracteres)</Label>
            <Textarea
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex.: teste interno de carteira em sandbox"
            />
            {reason.trim().length > 0 && reason.trim().length < 8 && (
              <p className="text-xs text-warning">
                Informe o motivo da alteração com pelo menos 8 caracteres.
              </p>
            )}
          </div>
          {environment === "sandbox" ? (
            <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm font-semibold text-warning">
              SANDBOX — saldo e produtos fictícios. Só compra produtos de teste; não vira saldo
              real.
            </p>
          ) : (
            <RealCreditPanel
              userId={userId}
              reason={reason}
              amountCents={Math.max(
                0,
                Math.round(Number(String(real).replace(",", ".")) * 100) || 0,
              )}
            />
          )}
          {environment === "sandbox" && (
            <Button
              disabled={!userId || reason.trim().length < 8 || run.isPending}
              onClick={() => setConfirmOpen(true)}
            >
              {run.isPending ? "Lançando..." : "Lançar valor"}
            </Button>
          )}
          <WalletCreditConfirm
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            environment={environment}
            pending={run.isPending}
            mfaRequired={false}
            customer={(() => {
              const c = (customers ?? []).find((p) => p.user_id === userId);
              return c ? `${c.username} — ${c.email}` : "—";
            })()}
            amountLabel={`Real R$ ${(Number(String(real).replace(",", ".")) || 0).toFixed(2).replace(".", ",")} · Promocional R$ ${(Number(String(promo).replace(",", ".")) || 0).toFixed(2).replace(".", ",")}`}
            onConfirmed={async () => {
              await run.mutateAsync().catch(() => undefined);
            }}
          />
        </div>
      </section>

      <section className="fin-panel p-6">
        <h2 className="font-display text-xl font-semibold">Extrato da carteira</h2>
        {isLoading ? (
          <Skeleton className="mt-5 h-64 w-full" />
        ) : ledgerError ? (
          <div className="mt-5">
            <QueryErrorState
              error={ledgerErr}
              onRetry={() => void refetchLedger()}
              retrying={ledgerFetching}
              what="o extrato da carteira"
            />
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Real</TableHead>
                  <TableHead>Promo</TableHead>
                  <TableHead>Ambiente</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(ledger ?? []).map((entry) => (
                  <TableRow key={String(entry["id"])}>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(String(entry["created_at"])).toLocaleString("pt-BR")}
                    </TableCell>
                    <TableCell className="text-sm">{String(entry["customer"] ?? "—")}</TableCell>
                    <TableCell className="text-xs">{String(entry["entry_type"])}</TableCell>
                    <TableCell className="text-sm">
                      {brl(Number(entry["real_amount_cents"] ?? 0))}
                    </TableCell>
                    <TableCell className="text-sm">
                      {brl(Number(entry["promo_amount_cents"] ?? 0))}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {String(entry["environment"])}
                    </TableCell>
                  </TableRow>
                ))}
                {(ledger ?? []).length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      Extrato vazio: nenhum lançamento registrado.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            {ledgerTotal > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <p className="text-muted-foreground">
                  Mostrando {(ledgerPage - 1) * (ledgerData?.pageSize ?? 200) + 1}–
                  {(ledgerPage - 1) * (ledgerData?.pageSize ?? 200) + (ledger ?? []).length} de{" "}
                  {ledgerTotal.toLocaleString("pt-BR")} lançamentos
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ledgerPage <= 1 || ledgerFetching}
                    onClick={() => setLedgerPage((p) => p - 1)}
                  >
                    Anterior
                  </Button>
                  <span className="text-muted-foreground">
                    Página {ledgerPage} de {ledgerPages}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ledgerPage >= ledgerPages || ledgerFetching}
                    onClick={() => setLedgerPage((p) => p + 1)}
                  >
                    Próxima
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
