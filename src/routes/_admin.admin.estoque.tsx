import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Boxes, ImageOff, RefreshCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductStock } from "@/components/admin-product-stock";
import { BatchImportDialog } from "@/components/admin-batch-import";
import { QueryErrorState } from "@/components/query-state";
import {
  getInventoryOverview,
  releaseExpiredReservations,
  restockInstagramFromSupplier,
  restockSupplierProduct,
  syncSupplierProductStock,
} from "@/lib/admin-inventory.functions";
import { listSettings, saveSetting } from "@/lib/admin-records.functions";

const title = "Estoque | Admin Franco";
const description = "Clique no produto para ver, colar, editar e apagar o estoque.";

export const Route = createFileRoute("/_admin/admin/estoque")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { produto?: number | undefined } => ({
    produto:
      typeof s["produto"] === "number" && Number.isInteger(s["produto"]) && s["produto"] > 0
        ? s["produto"]
        : undefined,
  }),
  component: InventoryPage,
});

const brl = (c: number) =>
  (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function InventoryPage() {
  const fetchOverview = useServerFn(getInventoryOverview);
  const release = useServerFn(releaseExpiredReservations);
  const qc = useQueryClient();
  const { produto } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-inventory-overview"],
    queryFn: () => fetchOverview(),
  });
  const [q, setQ] = useState("");
  const [batchOpen, setBatchOpen] = useState(false);
  const releaseExpired = useMutation({
    mutationFn: () => release(),
    onSuccess: (r) => {
      toast.success(`${r.released} reserva(s) liberada(s).`);
      void qc.invalidateQueries({ queryKey: ["admin-inventory-overview"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const products = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.products ?? [])
      .filter(
        (p) =>
          !t || p.name.toLowerCase().includes(t) || `#${p.id}`.includes(t) || String(p.id) === t,
      )
      .sort(
        (a, b) =>
          b.counts.available + b.counts.sold - (a.counts.available + a.counts.sold) ||
          a.name.localeCompare(b.name, "pt-BR"),
      );
  }, [data, q]);
  const open = produto != null ? (data?.products ?? []).find((p) => p.id === produto) : undefined;

  if (produto != null)
    return (
      <AdminSection
        eyebrow="Estoque"
        title={open?.name ?? `Produto #${produto}`}
        description={open ? `#${open.id} · ${brl(open.priceCents)}` : ""}
        icon={Boxes}
      >
        <Button
          variant="ghost"
          size="sm"
          className="mb-4 -ml-2"
          onClick={() => void navigate({ search: {} })}
        >
          <ArrowLeft className="mr-1 size-4" />
          Todos os produtos
        </Button>
        <ProductStock productId={produto} />
      </AdminSection>
    );

  return (
    <AdminSection
      eyebrow="Loja"
      title="Estoque"
      description="Clique no produto para ver o que você subiu, colar mais itens, editar ou apagar."
      icon={Boxes}
    >
      {isError && (
        <QueryErrorState
          error={error}
          onRetry={() => void refetch()}
          retrying={isFetching}
          what="o estoque"
        />
      )}

      {(data?.expiredReservations ?? 0) > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <AlertTriangle className="size-4" />
          <span>{data?.expiredReservations} reserva(s) vencida(s) prendendo itens.</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => releaseExpired.mutate()}
            disabled={releaseExpired.isPending}
          >
            <RefreshCcw className="mr-2 size-4" />
            Liberar agora
          </Button>
        </div>
      )}

      <InstagramRestock
        onDone={() => void qc.invalidateQueries({ queryKey: ["admin-inventory-overview"] })}
      />
      <SupplierProductPanel
        productId={279}
        name="Perfil Real Antigo #279"
        onDone={() => void qc.invalidateQueries({ queryKey: ["admin-inventory-overview"] })}
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            aria-label="Buscar produto"
            placeholder="Buscar produto ou #ID"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <Button variant="outline" onClick={() => setBatchOpen(true)} disabled={!data}>
          <Boxes className="mr-2 size-4" />
          Cadastrar lote de estoque
        </Button>
      </div>
      <BatchImportDialog
        products={data?.products ?? []}
        open={batchOpen}
        onOpenChange={setBatchOpen}
        onImported={() => void qc.invalidateQueries({ queryKey: ["admin-inventory-overview"] })}
      />

      {isLoading ? (
        <Skeleton className="h-80 w-full" />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {products.length === 0 && (
            <li className="p-6 text-center text-sm text-muted-foreground">
              Nenhum produto encontrado.
            </li>
          )}
          {products.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => void navigate({ search: { produto: p.id } })}
                className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-primary/5"
              >
                <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                  {p.image ? (
                    <img src={p.image} alt="" className="size-full object-cover" />
                  ) : (
                    <ImageOff className="size-4 text-muted-foreground" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {p.name} <span className="font-normal text-muted-foreground">#{p.id}</span>
                    {p.partnership === true && (
                      <Badge variant="outline" className="ml-2 border-success/50 text-success">
                        Sociedade
                      </Badge>
                    )}
                  </span>
                  <span
                    className={`block text-xs ${p.counts.available === 0 ? "text-destructive" : p.counts.available <= 3 ? "text-warning" : "text-muted-foreground"}`}
                  >
                    {p.counts.available} em estoque
                    {p.counts.sold ? ` · ${p.counts.sold} vendido(s)` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold">{brl(p.priceCents)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </AdminSection>
  );
}

function InstagramRestock({ onDone }: { onDone: () => void }) {
  const restock = useServerFn(restockInstagramFromSupplier);
  const [qty, setQty] = useState(10);
  const m = useMutation({
    mutationFn: () => restock({ data: { quantity: qty } }),
    onSuccess: (r) => {
      toast.success(`${r.imported} Instagram(s) no estoque. Entrega automática ativa.`);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
      <span className="font-semibold">Instagram Franco #278 · abastecer do fornecedor</span>
      <Input
        type="number"
        min={1}
        max={200}
        className="w-24"
        aria-label="Quantidade"
        value={qty}
        onChange={(e) => setQty(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
      />
      <Button
        size="sm"
        disabled={m.isPending}
        onClick={() => {
          if (window.confirm(`Comprar ${qty} unidade(s) no fornecedor agora? Gasta o saldo de lá.`))
            m.mutate();
        }}
      >
        {m.isPending ? "Comprando..." : "Comprar e ligar"}
      </Button>
    </div>
  );
}

function SupplierProductPanel({
  productId,
  name,
  onDone,
}: {
  productId: number;
  name: string;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const restock = useServerFn(restockSupplierProduct);
  const sync = useServerFn(syncSupplierProductStock);
  const fetchSettings = useServerFn(listSettings);
  const save = useServerFn(saveSetting);
  const key = `payments.sicoob_only.${productId}`;
  const settings = useQuery({ queryKey: ["admin-settings", key], queryFn: () => fetchSettings() });
  const sicoobOnly = settings.data?.find((s) => s.key === key)?.value === "true";
  const [qty, setQty] = useState(10);
  const buy = useMutation({
    mutationFn: () => restock({ data: { productId, quantity: qty } }),
    onSuccess: (r) => {
      toast.success(`${r.imported} unidade(s) no estoque. Entrega automática ativa.`);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const refresh = useMutation({
    mutationFn: () => sync({ data: { productId } }),
    onSuccess: (r) => {
      toast.success(`Estoque atualizado: ${r.total} unidades.`);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: (next: boolean) =>
      save({
        data: {
          key,
          value: next ? "true" : "false",
          group: "pagamentos",
          label: `PIX só Sicoob · ${name}`,
          isPublic: false,
        },
      }),
    onSuccess: (_r, next) => {
      toast.success(
        next
          ? "PIX deste produto agora só pelo Sicoob."
          : "PIX deste produto segue o provedor geral.",
      );
      void qc.invalidateQueries({ queryKey: ["admin-settings", key] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
      <span className="font-semibold">{name} · fornecedor</span>
      <Button
        size="sm"
        variant="outline"
        disabled={refresh.isPending}
        onClick={() => refresh.mutate()}
      >
        {refresh.isPending ? "Consultando..." : "Atualizar estoque"}
      </Button>
      <Button
        size="sm"
        variant={sicoobOnly ? "default" : "outline"}
        disabled={settings.isLoading || toggle.isPending}
        onClick={() => toggle.mutate(!sicoobOnly)}
      >
        PIX só Sicoob: {sicoobOnly ? "ligado" : "desligado"}
      </Button>
      <Input
        type="number"
        min={1}
        max={200}
        className="w-24"
        aria-label="Quantidade"
        value={qty}
        onChange={(e) => setQty(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
      />
      <Button
        size="sm"
        disabled={buy.isPending}
        onClick={() => {
          if (window.confirm(`Comprar ${qty} unidade(s) no fornecedor agora? Gasta o saldo de lá.`))
            buy.mutate();
        }}
      >
        {buy.isPending ? "Comprando..." : "Comprar e ligar"}
      </Button>
    </div>
  );
}
