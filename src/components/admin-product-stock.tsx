import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Layers, Pencil, PlusCircle, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { BatchRemoveDialog } from "@/components/admin-batch-manager";
import { QueryErrorState } from "@/components/query-state";
import { addProductStock, readProductStock } from "@/lib/admin-inventory.functions";
import { editStockUnit, removeManagedUnit } from "@/lib/admin-batch-manage.functions";

const STATUS: Record<string, { label: string; cls: string }> = {
  available: { label: "Disponível", cls: "bg-success/15 text-success" },
  reserved: { label: "Reservado", cls: "bg-warning/15 text-warning" },
  sold: { label: "Vendido", cls: "bg-destructive/15 text-destructive" },
  disabled: { label: "Desativado", cls: "bg-muted text-muted-foreground" },
  invalid: { label: "Inválido", cls: "bg-muted text-muted-foreground" },
  blocked: { label: "Bloqueado", cls: "bg-muted text-muted-foreground" },
  refunded: { label: "Estornado", cls: "bg-muted text-muted-foreground" },
};

/** Conta quantos itens a colagem vai gerar, do mesmo jeito que o servidor separa. */
export function countPasted(raw: string, mode: "lines" | "single") {
  if (!raw.trim()) return 0;
  return mode === "single"
    ? 1
    : raw
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .filter((l) => l.trim()).length;
}

/**
 * Bloco "Estoque" do produto (usado no Estoque e no cadastro do produto): resumo, colar itens e lista
 * de itens já legível, com Editar e lixeira. Lotes ficam por trás, só como resumo com opção de apagar.
 */
export function ProductStock({
  productId,
  onChanged,
}: {
  productId: number;
  onChanged?: () => void;
}) {
  const qc = useQueryClient();
  const read = useServerFn(readProductStock);
  const add = useServerFn(addProductStock);
  const edit = useServerFn(editStockUnit);
  const remove = useServerFn(removeManagedUnit);
  const key = ["admin-product-stock", productId];
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: key,
    queryFn: () => read({ data: { productId } }),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    for (const k of [["admin-inventory-overview"], ["admin-catalog-page"], ["storefront-catalog"]])
      void qc.invalidateQueries({ queryKey: k });
    onChanged?.();
  };

  const [raw, setRaw] = useState("");
  const [mode, setMode] = useState<"lines" | "single">("lines");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [removeBatchId, setRemoveBatchId] = useState<string | null>(null);
  const pasted = countPasted(raw, mode);

  const addM = useMutation({
    mutationFn: () => add({ data: { productId, raw, mode } }),
    onSuccess: (r) => {
      toast.success(
        `${r.imported} item(ns) adicionado(s)${r.skipped ? ` · ${r.skipped} já existia(m)` : ""}.`,
      );
      setRaw("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const editM = useMutation({
    mutationFn: (v: { id: string; value: string }) => edit({ data: v }),
    onSuccess: () => {
      toast.success("Item atualizado.");
      setEditing(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const delM = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Item removido do estoque.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const units = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.units ?? []).filter(
      (u) =>
        (filter === "all" || u.status === filter) &&
        (!t || u.value.toLowerCase().includes(t) || String(u.orderNumber ?? "").includes(t)),
    );
  }, [data, filter, q]);

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError)
    return (
      <QueryErrorState
        error={error}
        onRetry={() => void refetch()}
        retrying={isFetching}
        what="o estoque do produto"
      />
    );
  const c = data!.counts;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["Total de itens", c.total, "text-primary"],
            ["Disponíveis", c.available, "text-foreground"],
            ["Vendidos", c.sold, "text-foreground"],
          ] as const
        ).map(([l, v, cls]) => (
          <div key={l} className="rounded-lg border border-border bg-background p-3">
            <p className="text-xs text-muted-foreground">{l}</p>
            <p className={`text-2xl font-semibold ${cls}`}>{v}</p>
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-background p-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <PlusCircle className="size-4 text-primary" />
          Adicionar itens
        </p>
        <Textarea
          aria-label="Itens para adicionar"
          rows={5}
          className="font-mono text-xs"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder={"cole-aqui-o-item-1\ncole-aqui-o-item-2\nhttps://link.com\nemail:senha"}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["lines", "Cada linha é um item", "1 conta por linha (login:senha, chaves, links)."],
              [
                "single",
                "Todo o texto é um item só",
                "Conteúdo de várias linhas (cookie, JSON, tutorial).",
              ],
            ] as const
          ).map(([k, t, d]) => (
            <button
              key={k}
              type="button"
              aria-pressed={mode === k}
              onClick={() => setMode(k)}
              className={`rounded-lg border p-3 text-left transition-colors ${mode === k ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"}`}
            >
              <p className="text-sm font-medium">{t}</p>
              <p className="text-xs text-muted-foreground">{d}</p>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Button size="sm" disabled={!pasted || addM.isPending} onClick={() => addM.mutate()}>
            <PlusCircle className="mr-1 size-4" />
            {addM.isPending ? "Adicionando…" : "Adicionar"}
          </Button>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {pasted ? `${pasted} item(ns) para adicionar` : "Cole os itens acima."}
          </span>
        </div>
      </div>

      {data!.batches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Lotes:</span>
          {data!.batches.map((b) => (
            <span
              key={b.id}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background py-0.5 pl-2 pr-0.5"
            >
              <Layers className="size-3 text-primary" />
              {b.label} · {b.units}
              {b.environment !== "production" && " · teste"}
              <button
                type="button"
                aria-label={`Apagar lote ${b.label}`}
                className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setRemoveBatchId(b.id)}
              >
                <Trash2 className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium">
          Itens cadastrados <span className="text-muted-foreground">({data!.units.length})</span>
        </p>
        <div className="flex gap-2">
          <select
            aria-label="Filtrar itens"
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">Todos</option>
            <option value="available">Disponíveis</option>
            <option value="reserved">Reservados</option>
            <option value="sold">Vendidos</option>
            <option value="disabled">Desativados</option>
          </select>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-9 pl-8"
              aria-label="Buscar item"
              placeholder="Buscar item…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
        <ul className="max-h-[36rem] space-y-1.5 overflow-auto">
          {units.length === 0 && (
            <li className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              {data!.units.length
                ? "Nenhum item encontrado."
                : "Nenhum item ainda. Cole acima e clique em Adicionar."}
            </li>
          )}
          {units.map((u) => {
            const s = STATUS[u.status] ?? {
              label: u.status,
              cls: "bg-muted text-muted-foreground",
            };
            const editable = u.status === "available" && !u.linked;
            const isEditing = editing?.id === u.id;
            return (
              <li key={u.id} className="rounded-md border border-border bg-background p-2.5">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <span
                      className={`mb-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${s.cls}`}
                    >
                      {s.label}
                    </span>
                    {isEditing ? (
                      <div className="space-y-2">
                        <Textarea
                          aria-label="Editar item"
                          rows={Math.min(8, editing.value.split("\n").length + 1)}
                          className="font-mono text-xs"
                          value={editing.value}
                          onChange={(e) => setEditing({ id: u.id, value: e.target.value })}
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={editM.isPending}
                            onClick={() => editM.mutate(editing)}
                          >
                            Salvar
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap break-all font-mono text-xs">
                        {u.value || "—"}
                      </p>
                    )}
                  </div>
                  {!isEditing && (
                    <div className="flex shrink-0 items-center gap-1">
                      {u.orderId && (
                        <Link
                          to="/admin/pedidos"
                          search={{ pedido: u.orderId }}
                          className="text-xs text-primary underline"
                        >
                          Pedido #{u.orderNumber ?? "?"}
                        </Link>
                      )}
                      {editable && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => setEditing({ id: u.id, value: u.value })}
                          >
                            <Pencil className="mr-1 size-3" />
                            Editar
                          </Button>
                          <Button
                            size="icon"
                            variant="outline"
                            className="size-7 text-destructive"
                            aria-label="Remover item"
                            disabled={delM.isPending}
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Remover este item do estoque? Não dá para desfazer.",
                                )
                              )
                                delM.mutate(u.id);
                            }}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          Cada item é entregue para um único comprador e sai do estoque depois da venda.
        </p>
      </div>

      <BatchRemoveDialog
        id={removeBatchId}
        onClose={() => setRemoveBatchId(null)}
        onChanged={refresh}
      />
    </div>
  );
}
