import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plug } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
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
import { tabSearch } from "@/lib/admin-tabs";
import { listIntegrations, saveIntegration } from "@/lib/admin-integrations.functions";
import { asaasStatus, registerAsaasProductionWebhook } from "@/lib/asaas.functions";
import { SicoobCard } from "@/components/admin-sicoob-test";
import {
  listSupplierApplications,
  reviewSupplierApplication,
} from "@/lib/admin-integrations.functions";

export const Route = createFileRoute("/_admin/admin/integracoes")({
  head: () => ({
    meta: [
      { title: "Integrações | Admin Franco" },
      { name: "description", content: "Fornecedores, APIs e status de conexão." },
      { property: "og:title", content: "Integrações | Admin Franco" },
      { property: "og:description", content: "Fornecedores, APIs e status de conexão." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: tabSearch,
  component: IntegrationsPage,
});

const statusLabels: Record<string, string> = {
  not_configured: "Não configurado",
  configured: "Configurado",
  active: "Ativa",
  paused: "Pausada",
  error: "Com erro",
};

type IntegrationRow = {
  id: string;
  provider: string;
  display_name: string;
  status: string;
  environment: string;
  secret_alias: string | null;
  markup_basis_points: number;
  timeout_ms: number;
  rate_limit_per_minute: number;
  notes: string | null;
  last_checked_at: string | null;
  last_error: string | null;
};

function IntegrationsPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AdminSection
      eyebrow="Conexões"
      title="Fornecedores e integrações"
      description="Cadastro operacional das APIs, margem aplicada no servidor, histórico de chamadas e análise de fornecedores. Chaves e segredos nunca ficam no navegador."
      icon={Plug}
    >
      <Tabs
        value={tab || "apis"}
        onValueChange={(value) => void navigate({ to: ".", search: { tab: value } })}
        className="mt-8"
      >
        <TabsList className="flex-wrap">
          <TabsTrigger value="apis">APIs</TabsTrigger>
          <TabsTrigger value="fornecedores">Fornecedores</TabsTrigger>
        </TabsList>
        <TabsContent value="apis" className="mt-6 space-y-6">
          <SicoobCard />
          <AsaasCard />
          <ApisPanel />
        </TabsContent>
        <TabsContent value="fornecedores" className="mt-6">
          <SuppliersPanel />
        </TabsContent>
      </Tabs>
    </AdminSection>
  );
}

function ApisPanel() {
  const client = useQueryClient();
  const fetchAll = useServerFn(listIntegrations);
  const save = useServerFn(saveIntegration);
  const [editing, setEditing] = useState<IntegrationRow | null>(null);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-integrations"],
    queryFn: () => fetchAll(),
  });

  const mutation = useMutation({
    mutationFn: (payload: Parameters<typeof save>[0]) => save(payload),
    onSuccess: () => {
      toast.success("Integração atualizada.");
      setEditing(null);
      void client.invalidateQueries({ queryKey: ["admin-integrations"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="as integrações"
      />
    );
  if (isLoading) return <Skeleton className="h-72 w-full" />;

  return (
    <div className="space-y-8">
      {(data?.integrations.length ?? 0) === 0 ? (
        <p className="rounded-md border border-border bg-surface p-6 text-sm text-muted-foreground">
          Nenhuma integração cadastrada ainda.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Integração</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Ambiente</TableHead>
                <TableHead>Margem</TableHead>
                <TableHead>Limites</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.integrations as IntegrationRow[]).map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <p className="font-medium">{row.display_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.provider}
                      {row.secret_alias
                        ? ` · chave: ${row.secret_alias}`
                        : " · sem chave configurada"}
                    </p>
                    {row.last_error ? (
                      <p className="text-xs text-destructive">{row.last_error}</p>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        row.status === "active"
                          ? "default"
                          : row.status === "error"
                            ? "destructive"
                            : "outline"
                      }
                    >
                      {statusLabels[row.status] ?? row.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm">
                    {row.environment === "sandbox" ? "Sandbox" : "Produção"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {(row.markup_basis_points / 100).toFixed(2)}%
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {row.timeout_ms} ms · {row.rate_limit_per_minute}/min
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setEditing(row)}>
                      Editar
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold">Últimas chamadas</h3>
        {(data?.logs.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Nenhuma chamada registrada. O histórico aparece quando as integrações entrarem em
            operação.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Integração</TableHead>
                  <TableHead>Operação</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Duração</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs">
                      {new Date(log.created_at).toLocaleString("pt-BR")}
                    </TableCell>
                    <TableCell className="text-sm">{log.provider}</TableCell>
                    <TableCell className="text-sm">{log.operation}</TableCell>
                    <TableCell>
                      <Badge variant={log.outcome === "success" ? "default" : "destructive"}>
                        {log.outcome}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {log.duration_ms ? `${log.duration_ms} ms` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <div>
        <h3 className="text-sm font-semibold">Webhooks de pagamento</h3>
        {(data?.webhooks.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum webhook recebido até agora.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {data?.webhooks.map((event) => (
              <li key={event.id} className="rounded-md border border-border bg-surface px-3 py-2">
                <span className="font-medium">{event.provider}</span> · {event.status} ·{" "}
                {new Date(event.received_at).toLocaleString("pt-BR")}
                {event.error_message ? (
                  <span className="block text-xs text-destructive">{event.error_message}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <IntegrationDialog
        row={editing}
        onClose={() => setEditing(null)}
        onSave={(payload) => mutation.mutate(payload)}
        saving={mutation.isPending}
      />
    </div>
  );
}

function IntegrationDialog({
  row,
  onClose,
  onSave,
  saving,
}: {
  row: IntegrationRow | null;
  onClose: () => void;
  onSave: (payload: Parameters<ReturnType<typeof useServerFn<typeof saveIntegration>>>[0]) => void;
  saving: boolean;
}) {
  const [form, setForm] = useState<IntegrationRow | null>(row);
  if (row && form?.id !== row.id) setForm(row);
  if (!row || !form) return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.display_name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Nome exibido</Label>
            <Input
              value={form.display_name}
              onChange={(e) => setForm({ ...form, display_name: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Situação</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Ambiente</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                value={form.environment}
                onChange={(e) => setForm({ ...form, environment: e.target.value })}
              >
                <option value="production">Produção</option>
                <option value="sandbox">Sandbox</option>
              </select>
            </div>
            <div>
              <Label>Margem (%)</Label>
              <Input
                type="number"
                step="0.01"
                value={form.markup_basis_points / 100}
                onChange={(e) =>
                  setForm({
                    ...form,
                    markup_basis_points: Math.round(Number(e.target.value) * 100),
                  })
                }
              />
            </div>
            <div>
              <Label>Tempo limite (ms)</Label>
              <Input
                type="number"
                value={form.timeout_ms}
                onChange={(e) => setForm({ ...form, timeout_ms: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label>Chamadas por minuto</Label>
              <Input
                type="number"
                value={form.rate_limit_per_minute}
                onChange={(e) =>
                  setForm({ ...form, rate_limit_per_minute: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <Label>Apelido da chave</Label>
              <Input
                value={form.secret_alias ?? ""}
                placeholder="Ex.: PROXY_API_KEY"
                onChange={(e) => setForm({ ...form, secret_alias: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label>Observações</Label>
            <Textarea
              rows={3}
              value={form.notes ?? ""}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            O valor da chave em si não é salvo aqui: ele fica guardado com segurança no servidor.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              disabled={saving}
              onClick={() =>
                onSave({
                  data: {
                    id: form.id,
                    provider: form.provider,
                    displayName: form.display_name,
                    status: form.status as "active",
                    environment: form.environment as "production",
                    secretAlias: form.secret_alias ?? "",
                    markupBasisPoints: form.markup_basis_points,
                    timeoutMs: form.timeout_ms,
                    rateLimitPerMinute: form.rate_limit_per_minute,
                    notes: form.notes ?? "",
                  },
                })
              }
            >
              Salvar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SuppliersPanel() {
  const client = useQueryClient();
  const fetchAll = useServerFn(listSupplierApplications);
  const review = useServerFn(reviewSupplierApplication);
  const [note, setNote] = useState<Record<string, string>>({});
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-supplier-applications"],
    queryFn: () => fetchAll(),
  });
  const mutation = useMutation({
    mutationFn: (payload: {
      id: string;
      decision: "approved" | "rejected" | "pending";
      note?: string;
    }) => review({ data: payload }),
    onSuccess: () => {
      toast.success("Cadastro atualizado.");
      void client.invalidateQueries({ queryKey: ["admin-supplier-applications"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="os fornecedores"
      />
    );
  if (isLoading) return <Skeleton className="h-72 w-full" />;

  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-sm font-semibold">Solicitações</h3>
        {(data?.applications.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Nenhuma solicitação de fornecedor recebida.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {data?.applications.map((application) => (
              <div key={application.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{application.legal_name}</p>
                    <p className="text-xs text-muted-foreground">
                      CNPJ {application.cnpj} · {application.customer} {application.customerEmail}
                    </p>
                  </div>
                  <Badge
                    variant={
                      application.status === "approved"
                        ? "default"
                        : application.status === "rejected"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {application.status}
                  </Badge>
                </div>
                {application.review_note ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Parecer: {application.review_note}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Input
                    className="max-w-sm"
                    placeholder="Parecer (opcional)"
                    value={note[application.id] ?? ""}
                    onChange={(e) => setNote({ ...note, [application.id]: e.target.value })}
                  />
                  <Button
                    size="sm"
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation.mutate({
                        id: application.id,
                        decision: "approved",
                        note: note[application.id] ?? "",
                      })
                    }
                  >
                    Aprovar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation.mutate({
                        id: application.id,
                        decision: "rejected",
                        note: note[application.id] ?? "",
                      })
                    }
                  >
                    Recusar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="text-sm font-semibold">Fornecedores ativos</h3>
        {(data?.suppliers.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum fornecedor cadastrado.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>CNPJ</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Contato</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.suppliers.map((supplier) => (
                  <TableRow key={supplier.id}>
                    <TableCell className="font-medium">{supplier.legal_name}</TableCell>
                    <TableCell className="text-sm">{supplier.cnpj}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{supplier.status}</Badge>
                    </TableCell>
                    <TableCell className="text-sm">
                      {supplier.contact_name ?? "—"} {supplier.contact_phone ?? ""}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}

function AsaasCard() {
  const fetchStatus = useServerFn(asaasStatus);
  const registerWebhook = useServerFn(registerAsaasProductionWebhook);
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["asaas-status"],
    queryFn: () => fetchStatus(),
  });
  const webhookMutation = useMutation({
    mutationFn: () => registerWebhook({ data: { baseUrl: window.location.origin } }),
    onSuccess: (r) => toast.success(`Aviso automático cadastrado no Asaas: ${r.url}`),
    onError: (error: Error) => toast.error(error.message),
  });
  if (isLoading) return <Skeleton className="h-28 w-full" />;
  if (!data) return null;
  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-display text-lg font-semibold">Asaas — PIX e boleto</p>
          <p className="text-sm text-muted-foreground">
            {data.connected
              ? `Conectado: ${data.accountName} (conta ${data.accountStatus === "APPROVED" ? "aprovada" : data.accountStatus})`
              : data.error}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
            Testar conexão
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => webhookMutation.mutate()}
            disabled={
              webhookMutation.isPending || !data.connected || data.environment !== "production"
            }
          >
            {webhookMutation.isPending ? "Cadastrando…" : "Cadastrar aviso automático (produção)"}
          </Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant={data.connected ? "default" : "destructive"}>
          {data.connected ? "Conexão OK" : "Sem conexão"}
        </Badge>
        <Badge variant="outline">
          {data.environment === "production"
            ? "Ambiente real"
            : data.environment === "sandbox"
              ? "Ambiente de testes"
              : "Sem chave"}
        </Badge>
        <Badge variant={data.chargesEnabled ? "default" : "secondary"}>
          {data.chargesEnabled ? "Cobranças ligadas" : "Cobranças travadas"}
        </Badge>
        <Badge variant={data.webhookConfigured ? "default" : "secondary"}>
          {data.webhookConfigured ? "Aviso automático configurado" : "Aviso automático pendente"}
        </Badge>
      </div>
    </div>
  );
}
