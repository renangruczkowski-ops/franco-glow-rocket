import { createFileRoute, Link } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Layers,
  Loader2,
  Network,
  Pencil,
  Plus,
  Server,
  Wrench,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  adminListProxy,
  adminSaveProxyPlan,
  adminSaveProxyPurpose,
  adminSetProxyStatus,
} from "@/lib/proxy.functions";
import {
  PRODUCT_KINDS,
  PRODUCT_KIND_LABEL,
  PROXY_STATUS_LABEL,
  parseDeviceOptions,
  parseProtocolOptions,
  proxyCode,
} from "@/lib/proxy-pricing";
import { brl, statusTone } from "@/lib/proxy";
import { AdminProxySupplier } from "@/components/admin-proxy-supplier";
import { AdminProxyFulfillments } from "@/components/admin-proxy-fulfillments";

export const Route = createFileRoute("/_admin/admin/proxy")({
  head: () => ({
    meta: [
      { title: "Proxy | Admin Franco" },
      { name: "description", content: "Planos, finalidades e assinaturas de Proxy." },
      { property: "og:title", content: "Proxy | Admin Franco" },
      { property: "og:description", content: "Gestão do módulo Proxy." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminProxy,
});

type Data = Awaited<ReturnType<typeof adminListProxy>>;
type PlanRow = Data["plans"][number];

const toCents = (v: string) => {
  const t = v.trim().replace(",", ".");
  if (!t) return null;
  const n = Math.round(Number(t) * 100);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};
const fromCents = (v: number | null | undefined) => (v == null ? "" : (Number(v) / 100).toFixed(2));

function AdminProxy() {
  const fetchAll = useServerFn(adminListProxy);
  const q = useQuery({ queryKey: ["admin-proxy"], queryFn: () => fetchAll() });
  const [editing, setEditing] = useState<PlanRow | "new" | null>(null);
  return (
    <AdminSection
      eyebrow="Loja"
      title="Proxy"
      description="Planos de venda, finalidades e pedidos de Proxy. Integração com fornecedor, cobrança e provisionamento reais ainda não estão ativos."
      icon={Network}
    >
      <p className="mt-4 text-sm text-muted-foreground">
        A página pública e o painel do cliente são ligados em{" "}
        <Link to="/admin/visibilidade" className="text-brand-light hover:underline">
          Visibilidade das seções
        </Link>{" "}
        (itens "Proxy" e "Painel · Minhas proxies").
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline" className="pxa-btn">
          <Link to="/proxy" search={{ plano: "" } as never}>
            Pré-visualizar Proxy
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline" className="pxa-btn">
          <Link to="/dashboard/proxy">Pré-visualizar Minhas proxies</Link>
        </Button>
      </div>
      {q.isPending ? (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : q.isError ? (
        <div className="mt-6">
          <QueryErrorState
            error={q.error}
            onRetry={() => void q.refetch()}
            retrying={q.isFetching}
            what="os dados de Proxy"
          />
        </div>
      ) : (
        <Tabs defaultValue="dashboard" className="pxa mt-6">
          <TabsList className="pxa-tabs h-auto flex-wrap gap-1 p-1">
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="planos">Planos</TabsTrigger>
            <TabsTrigger value="operacao">Operação</TabsTrigger>
            <TabsTrigger value="fornecedor">Fornecedor</TabsTrigger>
            <TabsTrigger value="finalidades">Finalidades</TabsTrigger>
            <TabsTrigger value="assinaturas">
              Assinaturas ({q.data.subscriptions.length})
            </TabsTrigger>
          </TabsList>
          <TabsContent value="dashboard" className="mt-4">
            <ProxyDashboard subs={q.data.subscriptions} plans={q.data.plans} />
          </TabsContent>
          <TabsContent value="operacao" className="mt-4">
            <AdminProxyFulfillments />
          </TabsContent>
          <TabsContent value="fornecedor" className="mt-4">
            <AdminProxySupplier plans={q.data.plans as never} />
          </TabsContent>
          <TabsContent value="planos" className="mt-4">
            {editing ? (
              <PlanForm plan={editing === "new" ? null : editing} onDone={() => setEditing(null)} />
            ) : (
              <>
                <Button className="pxa-btn" onClick={() => setEditing("new")}>
                  <Plus /> Novo plano
                </Button>
                <div className="pxa-table mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="p-3">Plano</th>
                        <th className="p-3">Preço venda</th>
                        <th className="p-3">Custo fornecedor</th>
                        <th className="p-3">Qtd.</th>
                        <th className="p-3">Estado</th>
                        <th className="p-3" />
                      </tr>
                    </thead>
                    <tbody>
                      {q.data.plans.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-muted-foreground">
                            Nenhum plano cadastrado.
                          </td>
                        </tr>
                      )}
                      {q.data.plans.map((p) => (
                        <tr key={p.id} className="pxa-row border-t border-border">
                          <td className="p-3">
                            <p className="font-semibold">{p.public_name}</p>
                            <p className="font-mono text-xs text-muted-foreground">{p.code}</p>
                          </td>
                          <td className="p-3">
                            {p.price_cents == null ? "—" : brl(Number(p.price_cents))}
                          </td>
                          <td className="p-3">
                            {p.supplier_cost_cents == null
                              ? "—"
                              : brl(Number(p.supplier_cost_cents))}
                          </td>
                          <td className="p-3">
                            {p.min_quantity}–{p.max_quantity}
                          </td>
                          <td className="p-3 space-x-1">
                            {p.active ? (
                              <Badge className="gap-1">
                                <CheckCircle2 className="size-3" />
                                Ativo
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="gap-1">
                                <Clock className="size-3" />
                                Pausado
                              </Badge>
                            )}
                            {p.is_qa && <Badge variant="outline">QA</Badge>}
                            {p.featured && <Badge variant="outline">Destaque</Badge>}
                          </td>
                          <td className="p-3 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              className="pxa-btn"
                              onClick={() => setEditing(p)}
                            >
                              <Pencil />
                              Editar
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </TabsContent>
          <TabsContent value="finalidades" className="mt-4">
            <Purposes rows={q.data.purposes} />
          </TabsContent>
          <TabsContent value="assinaturas" className="mt-4">
            <Subscriptions rows={q.data.subscriptions} />
          </TabsContent>
        </Tabs>
      )}
    </AdminSection>
  );
}

const ext = (p: unknown, k: string) => (p as Record<string, unknown> | null)?.[k];
function PlanForm({ plan, onDone }: { plan: PlanRow | null; onDone: () => void }) {
  const save = useServerFn(adminSaveProxyPlan);
  const qc = useQueryClient();
  const [f, setF] = useState({
    code: plan?.code ?? "",
    public_name: plan?.public_name ?? "",
    short_description: plan?.short_description ?? "",
    description: plan?.description ?? "",
    protocols: (plan?.protocols ?? []).join(", "),
    locations: (plan?.locations ?? []).join(", "),
    min_quantity: String(plan?.min_quantity ?? 1),
    max_quantity: String(plan?.max_quantity ?? 1),
    cycle_days: String(plan?.cycle_days ?? 30),
    price: fromCents(plan?.price_cents),
    cost: fromCents(plan?.supplier_cost_cents),
    supplier_sku: plan?.supplier_sku ?? "",
    default_devices: String(plan?.default_devices ?? 1),
    devices: parseDeviceOptions(plan?.device_options)
      .map((d) => `${d.devices}=${fromCents(d.price_delta_cents)}`)
      .join("\n"),
    protocolPrices: parseProtocolOptions(plan?.protocol_options)
      .map((d) => `${d.protocol}=${fromCents(d.price_delta_cents)}`)
      .join("\n"),
    product_kind: String(
      (plan as Record<string, unknown> | null)?.["product_kind"] ?? "datacenter",
    ),
    options: JSON.stringify((plan as Record<string, unknown> | null)?.["options"] ?? {}, null, 2),
    replacement_policy: plan?.replacement_policy ?? "",
    active: plan?.active ?? false,
    featured: plan?.featured ?? false,
    sort_order: String(plan?.sort_order ?? 0),
    is_qa: plan?.is_qa ?? false,
    quantity_step: String(ext(plan, "quantity_step") ?? 1),
    quick_quantities: (
      (ext(plan, "quick_quantities") as number[] | undefined) ?? [1, 5, 10, 25, 50]
    ).join(", "),
    allowed_purposes: ((ext(plan, "allowed_purposes") as string[] | undefined) ?? []).join(", "),
    recommended_purpose: String(ext(plan, "recommended_purpose") ?? ""),
    renewal_enabled: Boolean(ext(plan, "renewal_enabled")),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const m = useMutation({
    mutationFn: () => {
      const list = (s: string) =>
        s
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
      const pairs = (s: string) =>
        s
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => {
            const [a, b] = l.split("=");
            const c = toCents(b ?? "0");
            if (c == null || Number.isNaN(c)) throw new Error(`Valor inválido em "${l}".`);
            return [a!.trim(), c] as const;
          });
      const price = toCents(f.price);
      const cost = toCents(f.cost);
      if (Number.isNaN(price) || Number.isNaN(cost)) throw new Error("Preço ou custo inválido.");
      let options: Record<string, unknown>;
      try {
        options = JSON.parse(f.options || "{}");
      } catch {
        throw new Error("Opções por tipo: JSON inválido.");
      }
      return save({
        data: {
          id: plan?.id,
          code: f.code.trim(),
          public_name: f.public_name,
          short_description: f.short_description,
          description: f.description,
          protocols: list(f.protocols),
          locations: list(f.locations),
          min_quantity: Number(f.min_quantity),
          max_quantity: Number(f.max_quantity),
          cycle_days: Number(f.cycle_days),
          price_cents: price,
          supplier_cost_cents: cost,
          supplier_sku: f.supplier_sku.trim() || null,
          default_devices: Number(f.default_devices),
          device_options: pairs(f.devices).map(([d, c]) => ({
            devices: Number(d),
            price_delta_cents: c,
          })),
          protocol_options: pairs(f.protocolPrices).map(([p, c]) => ({
            protocol: p,
            price_delta_cents: c,
          })),
          replacement_policy: f.replacement_policy,
          active: f.active,
          featured: f.featured,
          sort_order: Number(f.sort_order),
          is_qa: f.is_qa,
          product_kind: f.product_kind,
          options,
          quantity_step: Number(f.quantity_step) || 1,
          quick_quantities: list(f.quick_quantities)
            .map(Number)
            .filter((n) => Number.isInteger(n) && n > 0),
          allowed_purposes: list(f.allowed_purposes),
          recommended_purpose: f.recommended_purpose.trim() || null,
          renewal_enabled: f.renewal_enabled,
        },
      });
    },
    onSuccess: () => {
      toast.success("Plano salvo.");
      void qc.invalidateQueries({ queryKey: ["admin-proxy"] });
      void qc.invalidateQueries({ queryKey: ["proxy-catalog"] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const field = (k: keyof typeof f, label: string, hint?: string) => (
    <div className="space-y-1">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} value={String(f[k])} onChange={set(k)} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  return (
    <form
      className="space-y-4 rounded-lg border border-border bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {field("code", "Código interno", "Estável; minúsculas, números e hífen.")}
        {field("public_name", "Nome público")}
        {field("short_description", "Resumo do cartão")}
        {field("sort_order", "Ordem")}
      </div>
      <div className="space-y-1">
        <Label htmlFor="description">Descrição detalhada</Label>
        <Textarea id="description" value={f.description} onChange={set("description")} rows={4} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("protocols", "Protocolos", "Separados por vírgula, conforme fonte confirmada.")}
        {field("locations", "Localizações", "Separadas por vírgula.")}
        {field("min_quantity", "Quantidade mínima")}
        {field("max_quantity", "Quantidade máxima")}
        {field("cycle_days", "Ciclo (dias)")}
        {field("default_devices", "Dispositivos padrão")}
        {field(
          "price",
          "Preço de venda por proxy (R$)",
          "Vazio = não definido; o plano não pode ser ativado.",
        )}
        {field("cost", "Custo do fornecedor (R$)", "Visível só no Admin.")}
        {field("supplier_sku", "SKU do fornecedor", "Opcional; mapeamento para integração futura.")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="devices">Opções de dispositivos</Label>
          <Textarea
            id="devices"
            value={f.devices}
            onChange={set("devices")}
            rows={3}
            placeholder={"2=0\n5=5,00"}
          />
          <p className="text-xs text-muted-foreground">
            Uma por linha: dispositivos=acréscimo por proxy em R$.
          </p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="protocolPrices">Acréscimo por protocolo</Label>
          <Textarea
            id="protocolPrices"
            value={f.protocolPrices}
            onChange={set("protocolPrices")}
            rows={3}
            placeholder={"HTTP=0"}
          />
          <p className="text-xs text-muted-foreground">Uma por linha: protocolo=acréscimo em R$.</p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
        <div className="space-y-1">
          <Label htmlFor="product_kind">Tipo de produto</Label>
          <select
            id="product_kind"
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
            value={f.product_kind}
            onChange={set("product_kind")}
          >
            {PRODUCT_KINDS.map((k) => (
              <option key={k} value={k}>
                {PRODUCT_KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Residencial usa pacotes de tráfego; ISP/Mobile usam períodos.
          </p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="options">Opções por tipo (JSON)</Label>
          <Textarea
            id="options"
            className="font-mono text-xs"
            value={f.options}
            onChange={set("options")}
            rows={6}
          />
          <p className="text-xs text-muted-foreground">
            Chaves aceitas: bandwidth [mbps, price_delta_cents], traffic [gb, price_cents],
            countries/operators/rotations/target_sections [id, label], periods [id, label, days,
            price_cents]. Preencha só com dados confirmados do fornecedor.
          </p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("quantity_step", "Incremento de quantidade", "Ex.: 1 = de um em um.")}
        {field(
          "quick_quantities",
          "Atalhos de quantidade",
          "Separados por vírgula. Ex.: 1, 5, 10, 25, 50",
        )}
        {field(
          "allowed_purposes",
          "Finalidades permitidas",
          "Códigos separados por vírgula. Vazio = todas.",
        )}
        {field("recommended_purpose", "Finalidade recomendada", "Código da finalidade (opcional).")}
      </div>
      <div className="space-y-1">
        <Label htmlFor="replacement_policy">Política de troca/substituição</Label>
        <Textarea
          id="replacement_policy"
          value={f.replacement_policy}
          onChange={set("replacement_policy")}
          rows={2}
        />
      </div>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2">
          <Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /> Ativo na
          vitrine
        </label>
        <label className="flex items-center gap-2">
          <Switch checked={f.featured} onCheckedChange={(v) => setF({ ...f, featured: v })} />{" "}
          Destaque
        </label>
        <label className="flex items-center gap-2">
          <Switch checked={f.is_qa} onCheckedChange={(v) => setF({ ...f, is_qa: v })} /> Plano QA
          (só contas de teste)
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={f.renewal_enabled}
            onCheckedChange={(v) => setF({ ...f, renewal_enabled: v })}
          />{" "}
          Renovação disponível
        </label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="pxa-btn" disabled={m.isPending}>
          {m.isPending ? (
            <>
              <Loader2 className="animate-spin" />
              Salvando…
            </>
          ) : (
            "Salvar plano"
          )}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function Purposes({ rows }: { rows: Data["purposes"] }) {
  const save = useServerFn(adminSaveProxyPurpose);
  const qc = useQueryClient();
  const [draft, setDraft] = useState({ code: "", label: "" });
  const m = useMutation({
    mutationFn: (d: {
      code: string;
      label: string;
      description: string;
      active: boolean;
      sort_order: number;
    }) => save({ data: d }),
    onSuccess: () => {
      toast.success("Finalidade salva.");
      setDraft({ code: "", label: "" });
      void qc.invalidateQueries({ queryKey: ["admin-proxy"] });
      void qc.invalidateQueries({ queryKey: ["proxy-catalog"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div
          key={r.code}
          className="pxa-panel pxa-row flex items-center justify-between gap-3 px-4 py-3 text-sm"
        >
          <div>
            <p className="font-medium">{r.label}</p>
            <p className="font-mono text-xs text-muted-foreground">{r.code}</p>
          </div>
          <label className="flex items-center gap-2 text-xs">
            Ativa
            <Switch
              checked={r.active}
              onCheckedChange={(v) =>
                m.mutate({
                  code: r.code,
                  label: r.label,
                  description: r.description,
                  active: v,
                  sort_order: r.sort_order,
                })
              }
            />
          </label>
        </div>
      ))}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          m.mutate({
            ...draft,
            description: "",
            active: true,
            sort_order: (rows.at(-1)?.sort_order ?? 0) + 10,
          });
        }}
      >
        <Input
          aria-label="Código"
          placeholder="codigo"
          value={draft.code}
          onChange={(e) => setDraft({ ...draft, code: e.target.value })}
          className="w-40"
        />
        <Input
          aria-label="Nome"
          placeholder="Nome da finalidade"
          value={draft.label}
          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
          className="w-60"
        />
        <Button type="submit" className="pxa-btn" disabled={m.isPending}>
          {m.isPending ? (
            <>
              <Loader2 className="animate-spin" />
              Adicionando…
            </>
          ) : (
            <>
              <Plus />
              Adicionar
            </>
          )}
        </Button>
      </form>
    </div>
  );
}

function Subscriptions({ rows }: { rows: Data["subscriptions"] }) {
  const setStatus = useServerFn(adminSetProxyStatus);
  const qc = useQueryClient();
  const [filter, setFilter] = useState("all");
  const m = useMutation({
    mutationFn: (d: {
      id: string;
      status: "cancelled" | "provisioning_failed" | "awaiting_payment";
      reason: string;
    }) => setStatus({ data: d }),
    onSuccess: () => {
      toast.success("Estado atualizado.");
      void qc.invalidateQueries({ queryKey: ["admin-proxy"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const list = rows.filter((r) => filter === "all" || r.status === filter);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {[
          "all",
          "awaiting_payment",
          "provisioning",
          "provisioning_failed",
          "active",
          "cancelled",
        ].map((k) => (
          <Button
            key={k}
            size="sm"
            className="pxa-btn"
            aria-pressed={filter === k}
            variant={filter === k ? "default" : "outline"}
            onClick={() => setFilter(k)}
          >
            {k === "all" ? "Todas" : PROXY_STATUS_LABEL[k]}
          </Button>
        ))}
      </div>
      <ul className="mt-4 grid gap-2.5 sm:hidden" aria-label="Assinaturas">
        {list.length === 0 && (
          <li className="pxa-panel p-4 text-center text-sm text-muted-foreground">
            Nenhuma assinatura.
          </li>
        )}
        {list.map((r) => (
          <li key={r.id} className="pxa-panel p-3.5 text-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="font-mono font-semibold">
                {proxyCode(r.number)}
                {r.is_qa && (
                  <Badge variant="outline" className="ml-2">
                    QA
                  </Badge>
                )}
              </p>
              <Badge variant="outline" className={`shrink-0 ${statusTone(r.status)}`}>
                {PROXY_STATUS_LABEL[r.status]}
              </Badge>
            </div>
            <p className="mt-1 truncate text-xs text-muted-foreground">{r.owner_email}</p>
            <p className="mt-2 leading-5">
              {(r.plan_snapshot as { public_name?: string })?.public_name} · {r.quantity}× ·{" "}
              {r.location}
            </p>
            {r.sync_error && (
              <p className="mt-1 flex items-center gap-1 text-xs text-warning">
                <AlertTriangle className="size-3" />
                Falha de sincronização
              </p>
            )}
            <div className="mt-3 flex items-end justify-between gap-2">
              <div>
                <p className="font-display text-base font-bold">{brl(Number(r.total_cents))}</p>
                <p className="text-xs text-muted-foreground">
                  {r.cycle_end
                    ? `Vence ${new Date(r.cycle_end).toLocaleDateString("pt-BR")} · ${daysLeft(r.cycle_end)} dias`
                    : "Sem vencimento"}
                </p>
              </div>
              {r.status !== "cancelled" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="pxa-btn pxa-danger"
                  disabled={m.isPending}
                  onClick={() => {
                    const reason = window.prompt("Motivo do cancelamento (obrigatório):")?.trim();
                    if (reason) m.mutate({ id: r.id, status: "cancelled", reason });
                  }}
                >
                  {m.isPending && m.variables?.id === r.id ? (
                    <>
                      <Loader2 className="animate-spin" />
                      Cancelando…
                    </>
                  ) : (
                    <>
                      <XCircle />
                      Cancelar
                    </>
                  )}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="pxa-table mt-4 hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="p-3">Código</th>
              <th className="p-3">Cliente</th>
              <th className="p-3">Plano</th>
              <th className="p-3">Total</th>
              <th className="p-3">Vencimento</th>
              <th className="p-3">Estado</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-muted-foreground">
                  Nenhuma assinatura.
                </td>
              </tr>
            )}
            {list.map((r) => (
              <tr key={r.id} className="pxa-row border-t border-border">
                <td className="p-3 font-mono font-semibold">
                  {proxyCode(r.number)}
                  {r.is_qa && (
                    <Badge variant="outline" className="ml-2">
                      QA
                    </Badge>
                  )}
                </td>
                <td className="p-3">{r.owner_email}</td>
                <td className="p-3">
                  {(r.plan_snapshot as { public_name?: string })?.public_name} · {r.quantity}× ·{" "}
                  {r.location}
                </td>
                <td className="p-3">{brl(Number(r.total_cents))}</td>
                <td className="p-3 text-xs">
                  {r.cycle_end ? (
                    <>
                      {new Date(r.cycle_end).toLocaleDateString("pt-BR")}
                      <br />
                      <span className="text-muted-foreground">{daysLeft(r.cycle_end)} dias</span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="p-3">
                  <Badge variant="outline" className={`gap-1 ${statusTone(r.status)}`}>
                    {(() => {
                      const I =
                        r.status === "active"
                          ? CheckCircle2
                          : r.status === "cancelled"
                            ? XCircle
                            : r.status === "provisioning_failed"
                              ? AlertTriangle
                              : r.status === "awaiting_payment"
                                ? CreditCard
                                : Clock;
                      return <I className="size-3" />;
                    })()}
                    {PROXY_STATUS_LABEL[r.status]}
                  </Badge>
                  {r.sync_error && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-warning">
                      <AlertTriangle className="size-3" />
                      Falha de sincronização
                    </p>
                  )}
                </td>
                <td className="p-3 text-right">
                  {r.status !== "cancelled" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="pxa-btn pxa-danger"
                      disabled={m.isPending}
                      onClick={() => {
                        const reason = window
                          .prompt("Motivo do cancelamento (obrigatório):")
                          ?.trim();
                        if (reason) m.mutate({ id: r.id, status: "cancelled", reason });
                      }}
                    >
                      {m.isPending && m.variables?.id === r.id ? (
                        <>
                          <Loader2 className="animate-spin" />
                          Cancelando…
                        </>
                      ) : (
                        <>
                          <XCircle />
                          Cancelar
                        </>
                      )}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const daysLeft = (end: string) => Math.ceil((new Date(end).getTime() - Date.now()) / 86_400_000);

/** Indicadores calculados só a partir das assinaturas reais (QA separadas). */
function ProxyDashboard({ subs, plans }: { subs: Data["subscriptions"]; plans: Data["plans"] }) {
  const real = subs.filter((s) => !s.is_qa);
  const qa = subs.length - real.length;
  const active = real.filter((s) => s.status === "active");
  const soon = active.filter(
    (s) => s.cycle_end && daysLeft(s.cycle_end) <= 3 && daysLeft(s.cycle_end) >= 0,
  );
  const expired = real.filter(
    (s) =>
      s.status === "expired" || (s.status === "active" && s.cycle_end && daysLeft(s.cycle_end) < 0),
  );
  const cards = [
    ["Ativas", active.length, CheckCircle2, "success"],
    ["Vencendo (até 3 dias)", soon.length, CalendarClock, "warning"],
    ["Vencidas", expired.length, XCircle, "destructive"],
    [
      "Aguardando provisionamento",
      real.filter((s) => s.status === "provisioning" || s.status === "payment_confirmed").length,
      Wrench,
      "brand",
    ],
    [
      "Falhas",
      real.filter((s) => s.status === "provisioning_failed").length,
      AlertTriangle,
      "destructive",
    ],
    [
      "Aguardando pagamento",
      real.filter((s) => s.status === "awaiting_payment").length,
      CreditCard,
      "warning",
    ],
    ["Planos ativos", plans.filter((p) => p.active && !p.is_qa).length, Layers, "brand"],
  ] as const;
  const byKind = new Map<string, number>();
  for (const s of active) {
    const k = String((s.plan_snapshot as { product_kind?: string })?.product_kind ?? "datacenter");
    byKind.set(k, (byKind.get(k) ?? 0) + 1);
  }
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([l, v, I, t]) => (
          <div key={l} data-t={t} className="pxa-stat p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{l}</p>
              <span className="pxa-stat-ico">
                <I className="size-4" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-bold">{v}</p>
          </div>
        ))}
      </div>
      <div className="pxa-panel p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold">
          <Server className="size-4 text-brand-light" />
          Ativas por tipo
        </p>
        {byKind.size === 0 ? (
          <p className="mt-2 text-muted-foreground">Nenhuma proxy ativa.</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {[...byKind].map(([k, n]) => (
              <li key={k}>
                {PRODUCT_KIND_LABEL[k as keyof typeof PRODUCT_KIND_LABEL] ?? k}: {n}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Números das assinaturas reais. {qa} pedido(s) de teste (QA) ficam fora da contagem.
        Renovação automática e cobrança de proxy continuam desligadas.
      </p>
    </div>
  );
}
