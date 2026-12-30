import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  adminGetSupplierBalance,
  adminGetSupplierCatalog,
  adminLinkPlanToSupplier,
  adminSyncSupplierCatalog,
  adminSyncSupplierDetails,
  adminSyncSupplierGeo,
} from "@/lib/proxy-catalog.functions";
import { marginCents } from "@/lib/proxybr-catalog";
import { brl } from "@/lib/proxy";

type Plan = {
  id: string;
  public_name: string;
  code: string;
  price_cents: number | null;
  supplier_slug?: string | null;
};

export function AdminProxySupplier({ plans }: { plans: Plan[] }) {
  const get = useServerFn(adminGetSupplierCatalog);
  const sync = useServerFn(adminSyncSupplierCatalog);
  const bal = useServerFn(adminGetSupplierBalance);
  const link = useServerFn(adminLinkPlanToSupplier);
  const details = useServerFn(adminSyncSupplierDetails);
  const geo = useServerFn(adminSyncSupplierGeo);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-proxy-supplier"], queryFn: () => get() });
  const [balance, setBalance] = useState<string | null>(null);
  const syncM = useMutation({
    mutationFn: () => sync(),
    onSuccess: (r) => {
      toast.success(
        `Catálogo lido: ${r.total} planos (${r.diff.added.length} novos, ${r.diff.removed.length} removidos, ${r.diff.costChanged.length} com custo alterado).`,
      );
      void qc.invalidateQueries({ queryKey: ["admin-proxy-supplier"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const detM = useMutation({
    mutationFn: () => details({ data: { max: 20 } }),
    onSuccess: (r) => {
      toast.success(
        `Detalhes lidos: ${r.updated}${r.failed.length ? `, ${r.failed.length} com falha` : ""}${r.remaining ? `, ${r.remaining} para depois` : ""}.${r.stoppedFor ? ` Limite atingido: aguarde ${r.stoppedFor}s.` : ""}`,
      );
      void qc.invalidateQueries({ queryKey: ["admin-proxy-supplier"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const geoM = useMutation({
    mutationFn: () => geo(),
    onSuccess: (r) => {
      toast.success(
        `${r.cached ? "Geografia do cache" : "Geografia lida"}: ${r.countries} países.`,
      );
      void qc.invalidateQueries({ queryKey: ["admin-proxy-supplier"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const balM = useMutation({
    mutationFn: () => bal(),
    onSuccess: (r) => setBalance(r.balance ?? "indisponível"),
    onError: (e: Error) => toast.error(e.message),
  });
  const linkM = useMutation({
    mutationFn: (d: { planId: string; slug: string | null }) => link({ data: d }),
    onSuccess: () => {
      toast.success("Ligação salva.");
      void qc.invalidateQueries({ queryKey: ["admin-proxy"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isPending) return <Skeleton className="h-48" />;
  if (q.isError) return <p className="text-sm">{(q.error as Error).message}</p>;
  const cat = q.data.catalog.filter((c) => !c.removed_at);
  const costBy = new Map(cat.map((c) => [c.slug, c.cost_cents]));
  const withPending = cat.filter((c) => c.pending.length > 0);
  const ready = cat.length - withPending.length;
  const blocked = q.data.blockedUntil ? new Date(q.data.blockedUntil) : null;
  const off = !q.data.configured || Boolean(blocked);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-surface p-4 text-sm">
        <p className="font-medium">Somente leitura do catálogo do fornecedor</p>
        <p className="mt-1 text-muted-foreground">
          Compras, cobrança, renovação e entrega continuam desativadas. Ligar um plano aqui não o
          ativa na vitrine.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {q.data.configured ? (
            <Badge>Credencial configurada</Badge>
          ) : (
            <Badge variant="outline">Credencial não configurada</Badge>
          )}
          <Button size="sm" disabled={off || syncM.isPending} onClick={() => syncM.mutate()}>
            {syncM.isPending ? "Lendo..." : "Sincronizar catálogo"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={off || detM.isPending || cat.length === 0}
            onClick={() => detM.mutate()}
          >
            {detM.isPending ? "Lendo detalhes..." : "Ler detalhes dos planos"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={off || geoM.isPending}
            onClick={() => geoM.mutate()}
          >
            Ler geografia residencial
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={off || balM.isPending}
            onClick={() => balM.mutate()}
          >
            Ver saldo no fornecedor
          </Button>
          {balance && (
            <span className="text-muted-foreground">
              Saldo no fornecedor (não é a carteira Franco): {balance}
            </span>
          )}
        </div>
        {blocked && (
          <p className="mt-2 text-destructive">
            Fornecedor pediu pausa. Novas consultas liberadas às{" "}
            {blocked.toLocaleTimeString("pt-BR")}.
          </p>
        )}
        {!q.data.configured && (
          <p className="mt-2 text-muted-foreground">
            Sem a credencial, a vitrine Proxy segue apenas com planos QA fictícios.
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Limite compartilhado de 60 consultas/min. Detalhes são reaproveitados por 6 h e a
          geografia por 12 h
          {q.data.geoFetchedAt
            ? ` (última leitura ${new Date(q.data.geoFetchedAt).toLocaleString("pt-BR")})`
            : ""}
          .
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-3">
          <p className="text-xs text-muted-foreground">Planos do fornecedor</p>
          <p className="text-2xl font-semibold">{cat.length}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3">
          <p className="text-xs text-muted-foreground">Prontos para revisão</p>
          <p className="text-2xl font-semibold">{ready}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3">
          <p className="text-xs text-muted-foreground">Faltando mapear/precificar</p>
          <p className="text-2xl font-semibold">{withPending.length}</p>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        "Pronto" significa apenas que existe preço Franco para as opções lidas. Nenhum plano é
        ativado ou mostrado a clientes automaticamente.
      </p>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs text-muted-foreground">
            <tr>
              <th className="p-3">Plano do fornecedor</th>
              <th className="p-3">Tipo</th>
              <th className="p-3">Custo</th>
              <th className="p-3">Disponível</th>
              <th className="p-3">Opções lidas</th>
              <th className="p-3">Pendências</th>
              <th className="p-3">Lido em</th>
            </tr>
          </thead>
          <tbody>
            {cat.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-muted-foreground">
                  Nenhum plano lido ainda.
                </td>
              </tr>
            )}
            {cat.map((c) => (
              <tr key={c.slug} className="border-t border-border">
                <td className="p-3">
                  <p>{c.supplier_name}</p>
                  <p className="font-mono text-xs text-muted-foreground">{c.slug}</p>
                </td>
                <td className="p-3">{c.kind}</td>
                <td className="p-3">{c.cost_cents == null ? "—" : brl(c.cost_cents)}</td>
                <td className="p-3">{c.available ? "Sim" : "Não"}</td>
                <td className="p-3 text-xs text-muted-foreground">
                  {c.supplier_options ? optSummary(c.supplier_options) : "—"}
                </td>
                <td className="p-3">
                  {c.pending.length === 0 ? (
                    <Badge>Pronto</Badge>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {c.pending.map((p) => (
                        <Badge key={p.code} variant="outline">
                          {p.label}
                        </Badge>
                      ))}
                    </div>
                  )}
                </td>
                <td className="p-3 text-xs">{new Date(c.fetched_at).toLocaleString("pt-BR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Ligação plano Franco ↔ fornecedor</p>
        <div className="space-y-2">
          {plans.map((p) => {
            const m = marginCents(
              p.price_cents,
              p.supplier_slug ? (costBy.get(p.supplier_slug) ?? null) : null,
            );
            return (
              <div
                key={p.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2 text-sm"
              >
                <span className="min-w-40 font-medium">{p.public_name}</span>
                <select
                  aria-label={`Plano do fornecedor para ${p.public_name}`}
                  className="rounded border border-border bg-background px-2 py-1"
                  value={p.supplier_slug ?? ""}
                  disabled={linkM.isPending}
                  onChange={(e) => linkM.mutate({ planId: p.id, slug: e.target.value || null })}
                >
                  <option value="">Sem ligação</option>
                  {cat.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.supplier_name}
                    </option>
                  ))}
                </select>
                {m != null && (
                  <span className={m < 0 ? "text-destructive" : "text-muted-foreground"}>
                    Margem por unidade: {brl(m)}
                    {m < 0 ? " (negativa)" : ""}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function optSummary(o: {
  countries: unknown[];
  periods: unknown[];
  operators: unknown[];
  rotations: unknown[];
  traffic_gb: number[];
  protocols: string[];
}) {
  const parts = [
    o.countries.length && `${o.countries.length} países`,
    o.periods.length && `${o.periods.length} períodos`,
    o.operators.length && `${o.operators.length} operadoras`,
    o.rotations.length && `${o.rotations.length} rotações`,
    o.traffic_gb.length && `GB: ${o.traffic_gb.join(", ")}`,
    o.protocols.length && o.protocols.join("/"),
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Nenhuma opção informada";
}
