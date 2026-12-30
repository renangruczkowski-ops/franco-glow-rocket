import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { QrCode, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getPixCheckoutMode,
  getPixProvider,
  listPixCharges,
  recheckPixCharge,
  setPixCheckoutMode,
  setPixProvider,
} from "@/lib/admin-pix.functions";

import { AsaasAdminPreparation } from "@/components/asaas-admin-preparation";

export const Route = createFileRoute("/_admin/admin/cobrancas-pix")({
  head: () => ({
    meta: [
      { title: "Cobranças PIX | Admin Franco" },
      {
        name: "description",
        content: "Acompanhe todas as cobranças PIX criadas, com txid, status e valor.",
      },
      { property: "og:title", content: "Cobranças PIX | Admin Franco" },
      { property: "og:description", content: "Acompanhe todas as cobranças PIX criadas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PixChargesPage,
});

const brl = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

function PixChargesPage() {
  const list = useServerFn(listPixCharges);
  const recheck = useServerFn(recheckPixCharge);
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-pix-charges"],
    queryFn: () => list(),
    refetchInterval: 30_000,
  });
  const rows = (data ?? []).filter(
    (r) =>
      !q ||
      `${r.txid} ${r.label} ${r.customer ?? ""} ${r.status}`
        .toLowerCase()
        .includes(q.toLowerCase()),
  );

  async function check(txid: string) {
    setBusy(txid);
    try {
      const r = await recheck({ data: { txid } });
      toast.message(`Sicoob: ${r.result}`);
      await qc.invalidateQueries({ queryKey: ["admin-pix-charges"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao consultar.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminSection
      eyebrow="Financeiro"
      title="Cobranças PIX"
      description="Todas as cobranças PIX criadas para pedidos e recargas da carteira. Atualiza sozinho a cada 30 segundos."
      icon={QrCode}
    >
      <PixModeSwitch />
      <PixProviderSwitch />
      <AsaasAdminPreparation />
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por txid, pedido, cliente ou status"
          className="max-w-md"
        />
        <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw className={isFetching ? "animate-spin" : ""} />
          Atualizar
        </Button>
      </div>
      <div className="mt-5 overflow-x-auto rounded-lg border border-border bg-surface">
        {isPending ? (
          <Skeleton className="h-64" />
        ) : error ? (
          <div className="p-4">
            <QueryErrorState
              error={error}
              onRetry={() => void refetch()}
              retrying={isFetching}
              what="as cobranças PIX"
            />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">Nenhuma cobrança PIX encontrada.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Criada em</TableHead>
                <TableHead>Origem</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>txid</TableHead>
                <TableHead>Banco</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.kind}-${r.id}`}>
                  <TableCell className="whitespace-nowrap text-xs">
                    {new Date(r.createdAt).toLocaleString("pt-BR")}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{r.label}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {r.customer ?? "—"}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.txid}</TableCell>
                  <TableCell>
                    <span className="text-sm capitalize">{r.provider}</span>{" "}
                    <Badge variant={r.environment === "production" ? "default" : "outline"}>
                      {r.environment === "production" ? "PRODUÇÃO" : "TESTE"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm">{r.status}</TableCell>
                  <TableCell className="text-right font-semibold">{brl(r.amountCents)}</TableCell>
                  <TableCell>
                    {r.provider === "sicoob" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === r.txid}
                        onClick={() => void check(r.txid)}
                      >
                        {busy === r.txid ? <RefreshCw className="animate-spin" /> : <RefreshCw />}
                        Consultar
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </AdminSection>
  );
}

const MODES = [
  { value: "all", label: "Ligado para todos", hint: "Qualquer cliente logado paga por PIX real." },
  {
    value: "admin",
    label: "Só Admin",
    hint: "Apenas contas Admin/Super Admin (teste controlado).",
  },
  { value: "off", label: "Desligado", hint: "Ninguém consegue pagar por PIX no checkout." },
] as const;

function PixModeSwitch() {
  const get = useServerFn(getPixCheckoutMode);
  const set = useServerFn(setPixCheckoutMode);
  const qc = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);
  const { data, isPending } = useQuery({ queryKey: ["admin-pix-mode"], queryFn: () => get() });
  async function choose(mode: "all" | "admin" | "off") {
    if (mode === data?.mode) return;
    if (
      mode === "off" &&
      !window.confirm("Desligar o PIX? Nenhum cliente conseguirá pagar até você ligar de novo.")
    )
      return;
    setSaving(mode);
    try {
      await set({ data: { mode } });
      await qc.invalidateQueries({ queryKey: ["admin-pix-mode"] });
      toast.success("PIX atualizado. Vale na hora para todo o site.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSaving(null);
    }
  }
  return (
    <div className="mt-8 rounded-lg border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold">PIX real no checkout</h2>
          <p className="text-sm text-muted-foreground">
            Escolha quem pode pagar por PIX. A mudança vale imediatamente e fica no histórico.
          </p>
        </div>
        {isPending ? (
          <Skeleton className="h-6 w-28" />
        ) : (
          <Badge
            variant={
              data?.mode === "all" ? "default" : data?.mode === "admin" ? "outline" : "destructive"
            }
          >
            {MODES.find((m) => m.value === data?.mode)?.label ?? "—"}
          </Badge>
        )}
      </div>
      {data && !data.bridgeConfigured && (
        <p className="mt-3 text-sm text-destructive">
          A ligação com o Sicoob não está configurada; o PIX fica desligado até isso ser resolvido.
        </p>
      )}
      <div
        className="mt-4 grid gap-2 sm:grid-cols-3"
        role="radiogroup"
        aria-label="Quem pode pagar por PIX"
      >
        {MODES.map((m) => {
          const active = data?.mode === m.value;
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={isPending || saving !== null}
              onClick={() => void choose(m.value)}
              className={`rounded-lg border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${active ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}
            >
              <span className="flex items-center gap-2 font-medium">
                {saving === m.value && <RefreshCw className="size-3 animate-spin" />}
                {m.label}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{m.hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PixProviderSwitch() {
  const get = useServerFn(getPixProvider);
  const set = useServerFn(setPixProvider);
  const qc = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-pix-provider"],
    queryFn: () => get(),
  });
  async function choose(provider: "sicoob" | "asaas") {
    if (provider === data?.provider) return;
    if (
      !window.confirm(
        `Trocar o provedor do PIX dos NOVOS pedidos para ${provider === "asaas" ? "Asaas" : "Sicoob"}? Pedidos já criados continuam no provedor original.`,
      )
    )
      return;
    setSaving(provider);
    try {
      await set({ data: { provider } });
      await qc.invalidateQueries({ queryKey: ["admin-pix-provider"] });
      toast.success("Provedor atualizado para os novos pedidos.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSaving(null);
    }
  }
  const a = data?.asaas;
  const opts = [
    { value: "sicoob" as const, label: "Sicoob", hint: "Provedor atual do checkout." },
    {
      value: "asaas" as const,
      label: "Asaas",
      hint:
        a?.configured && a.chargesEnabled
          ? "Pronto para uso."
          : "Indisponível: produção não configurada ou cobranças desligadas.",
    },
  ];
  return (
    <div className="mt-6 rounded-lg border border-border bg-surface p-5">
      <h2 className="font-display text-lg font-semibold">Provedor do PIX</h2>
      <p className="text-sm text-muted-foreground">
        Vale só para novos pedidos. Cada pedido existente continua no provedor que o criou.
      </p>
      {error && (
        <div className="mt-3">
          <QueryErrorState
            error={error}
            onRetry={() => void refetch()}
            retrying={isFetching}
            what="o provedor PIX"
          />
        </div>
      )}
      {a && (
        <p className="mt-3 text-xs text-muted-foreground">
          Asaas produção — ambiente declarado: {a.environmentDeclared ? "sim" : "não"} · chave de
          produção: {a.productionKey ? "sim" : "não"} · token do aviso:{" "}
          {a.webhookToken ? "sim" : "não"} · cobranças:{" "}
          {a.chargesEnabled ? "ligadas" : "desligadas"}
        </p>
      )}
      <div
        className="mt-4 grid gap-2 sm:grid-cols-2"
        role="radiogroup"
        aria-label="Provedor do PIX"
      >
        {opts.map((m) => {
          const active = data?.provider === m.value;
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={isPending || saving !== null}
              onClick={() => void choose(m.value)}
              className={`rounded-lg border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${active ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}
            >
              <span className="flex items-center gap-2 font-medium">
                {saving === m.value && <RefreshCw className="size-3 animate-spin" />}
                {m.label}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{m.hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
