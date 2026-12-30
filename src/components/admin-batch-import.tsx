import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  getInventoryImportFormat,
  importInventoryBatch,
  importInventoryGridBatch,
  previewInventoryGridImport,
  previewInventoryImport,
} from "@/lib/admin-inventory.functions";

type Product = { id: number; name: string; platform?: string | null };
type Format = NonNullable<Awaited<ReturnType<typeof getInventoryImportFormat>>>;
type Report = {
  total: number;
  importable: number;
  duplicatesInFile: number;
  alreadyInStock: number;
  invalid: Array<{ line: number; reason: string }>;
  sample: string[];
};

const sel = "h-10 rounded-md border border-border bg-background px-3 text-sm";
const cellCls = "h-8 w-56 rounded border border-input bg-background px-2 font-mono text-xs";

/**
 * Cadastro de lotes em etapas: produto → lote → unidades (grade ou texto) → prévia e confirmação.
 * A grade abre com as colunas do formato confirmado do produto exato; colagem de planilha preserva
 * células vazias e cabeçalhos só viram mapeamento depois de confirmação do administrador.
 */
export function BatchImportDialog({
  products,
  open,
  onOpenChange,
  onImported,
}: {
  products: Product[];
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImported: () => void;
}) {
  const previewText = useServerFn(previewInventoryImport);
  const importText = useServerFn(importInventoryBatch);
  const previewGrid = useServerFn(previewInventoryGridImport);
  const importGrid = useServerFn(importInventoryGridBatch);
  const getFormat = useServerFn(getInventoryImportFormat);

  const [productId, setProductId] = useState("");
  const [label, setLabel] = useState("");
  const [environment, setEnvironment] = useState<"production" | "sandbox">("sandbox");
  const [source, setSource] = useState("");
  const [linkDate, setLinkDate] = useState("");
  const [mode, setMode] = useState<"grid" | "text">("grid");
  const [units, setUnits] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [mapping, setMapping] = useState<{
    headers: string[];
    data: string[][];
    order: number[];
  } | null>(null);

  const pid = productId ? Number(productId) : null;
  const product = products.find((p) => p.id === pid);
  const fmtQ = useQuery({
    queryKey: ["import-format", pid],
    queryFn: () => getFormat({ data: { productId: pid! } }),
    enabled: !!pid && open,
  });
  const fmt: Format | null = fmtQ.data ?? null;
  const cols = fmt?.fields.length ?? 0;

  // Grade começa com 3 linhas vazias nas colunas do formato confirmado.
  useEffect(() => {
    if (fmt) {
      setRows((prev) =>
        prev.length && prev[0]?.length === fmt.fields.length
          ? prev
          : Array.from({ length: 3 }, () => Array(fmt.fields.length).fill("")),
      );
      setMode("grid");
    } else {
      setRows([]);
      setMode("text");
    }
    setReport(null);
    setMapping(null);
  }, [fmt]);

  const gridData = useMemo(() => rows.filter((r) => r.some((c) => c.trim().length > 0)), [rows]);

  const analyse = useMutation({
    mutationFn: async (): Promise<Report> => {
      if (mode === "grid") {
        const r = await previewGrid({ data: { productId: pid!, rows: gridData, environment } });
        return {
          total: r.total,
          importable: r.importable,
          duplicatesInFile: r.duplicatesInFile,
          alreadyInStock: r.alreadyInStock,
          invalid: r.invalid,
          sample: r.sample,
        };
      }
      const r = await previewText({ data: { productId: pid!, raw: units, environment } });
      return {
        total: r.totalLines,
        importable: r.importable,
        duplicatesInFile: r.duplicatesInFile,
        alreadyInStock: r.alreadyInStock,
        invalid: r.invalid,
        sample: r.sample,
      };
    },
    onSuccess: (r) => setReport(r),
    onError: (e: Error) => {
      setReport(null);
      toast.error(e.message);
    },
  });
  const save = useMutation({
    mutationFn: () =>
      mode === "grid"
        ? importGrid({
            data: {
              productId: pid!,
              rows: gridData,
              label: label.trim(),
              environment,
              source: source.trim(),
              ...(linkDate ? { linkGeneratedOn: linkDate } : {}),
            },
          })
        : importText({
            data: {
              productId: pid!,
              raw: units,
              label: label.trim(),
              environment,
              source: source.trim(),
              ...(linkDate ? { linkGeneratedOn: linkDate } : {}),
            },
          }),
    onSuccess: (r) => {
      toast.success(
        `Lote criado: ${r.imported} unidade(s) importada(s), ${r.skipped} ignorada(s).`,
      );
      setUnits("");
      setLabel("");
      setSource("");
      setLinkDate("");
      setReport(null);
      setRows(Array.from({ length: 3 }, () => Array(cols).fill("")));
      onOpenChange(false);
      onImported();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setCell = (ri: number, ci: number, v: string) => {
    setRows(rows.map((r, i) => (i === ri ? r.map((c, j) => (j === ci ? v : c)) : r)));
    setReport(null);
  };
  const addRow = () => setRows([...rows, Array(cols).fill("")]);
  const removeRow = (ri: number) => {
    setRows(rows.filter((_, i) => i !== ri));
    setReport(null);
  };

  const applyPaste = (data: string[][]) => {
    if (!fmt) return;
    if (data.some((r) => r.length > cols)) {
      toast.error(`A colagem tem mais colunas do que o formato (${cols}). Nada foi colado.`);
      return;
    }
    setRows((prev) => {
      const next = prev.map((r) => [...r]);
      data.forEach((line, i) => {
        while (next.length <= i) next.push(Array(cols).fill(""));
        const row = Array(cols).fill("");
        line.forEach((cell, j) => {
          row[j] = cell;
        });
        next[i] = row; // colar substitui a partir da primeira linha, preservando posições das células vazias
      });
      return next;
    });
    setReport(null);
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text/plain");
    if (!fmt || !text || (!text.includes("\t") && !text.includes("\n"))) return; // colagem de célula única: padrão do navegador
    e.preventDefault();
    const parsed = text
      .replace(/\r\n?/g, "\n")
      .replace(/\n+$/, "")
      .split("\n")
      .map((l) => l.split("\t"));
    const labels = fmt.fields.map((f) => f.label.trim().toLowerCase());
    const first = parsed[0] ?? [];
    const order = first.map((h) => labels.indexOf(h.trim().toLowerCase()));
    // Cabeçalhos reconhecidos: mostrar o mapeamento e exigir confirmação, nunca aplicar em silêncio.
    if (parsed.length > 1 && first.length > 1 && order.every((i) => i >= 0)) {
      setMapping({ headers: first, data: parsed.slice(1), order });
      return;
    }
    applyPaste(parsed);
  };

  const confirmMapping = () => {
    if (!mapping) return;
    const remapped = mapping.data.map((line) => {
      const row = Array(cols).fill("");
      line.forEach((cell, j) => {
        const target = mapping.order[j];
        if (target != null && target >= 0) row[target] = cell;
      });
      return row;
    });
    applyPaste(remapped);
    toast.success("Mapeamento aplicado. Confira a grade antes de importar.");
    setMapping(null);
  };

  const ready =
    !!pid &&
    !!label.trim() &&
    !!source.trim() &&
    (mode === "grid" ? gridData.length > 0 : !!units.trim());
  const canImport =
    ready && !!report && report.invalid.length === 0 && report.importable > 0 && !save.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) {
          setReport(null);
          setMapping(null);
        }
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Cadastrar lote de estoque</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">Etapa 1 — Produto</Label>
            <select
              aria-label="Produto do lote"
              className={sel}
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                setReport(null);
                setMapping(null);
              }}
            >
              <option value="">Selecione o anúncio do catálogo</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} · {p.name}
                </option>
              ))}
            </select>
            {product && (
              <div className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                <p>
                  <span className="text-foreground font-medium">
                    #{product.id} · {product.name}
                  </span>{" "}
                  · Plataforma: {product.platform ?? "não informada"}
                </p>
                {fmtQ.isLoading ? (
                  <p>Conferindo formato…</p>
                ) : fmt ? (
                  <p>
                    Tipo de unidade:{" "}
                    <span className="text-foreground">{fmt.unitType ?? "não informado"}</span> ·
                    Formato confirmado v{fmt.version ?? 1}:{" "}
                    {fmt.fields.map((f) => f.label).join(" | ")} · campos separados por{" "}
                    <code>{fmt.separator}</code> · unidades separadas por uma linha em branco
                    {fmt.unitSeparator ? (
                      <>
                        {" "}
                        (a linha <code>{fmt.unitSeparator}</code> legada também é aceita)
                      </>
                    ) : null}
                  </p>
                ) : (
                  <p className="text-warning">
                    Este produto não tem formato confirmado em "Formato das unidades": a grade fica
                    indisponível e a importação por texto segue as regras antigas (uma unidade por
                    linha ou blocos "Produto:").
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-4">
            <div className="grid gap-2">
              <Label className="text-xs text-muted-foreground">
                Etapa 2 — Lote (uma vez para todas as unidades)
              </Label>
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="BMs 250 — lote 01"
              />
            </div>
            <div className="grid gap-2">
              <Label className="text-xs text-muted-foreground">Origem</Label>
              <Input
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Fornecedor ou produção própria"
              />
            </div>
            <div className="grid gap-2">
              <Label className="text-xs text-muted-foreground">Ambiente</Label>
              <select
                aria-label="Ambiente do lote"
                className={sel}
                value={environment}
                onChange={(e) => {
                  setEnvironment(e.target.value as "production" | "sandbox");
                  setReport(null);
                }}
              >
                <option value="sandbox">Sandbox (teste)</option>
                <option value="production">Produção</option>
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="batch-link-date" className="text-xs text-muted-foreground">
                Links gerados em (opcional)
              </Label>
              <Input
                id="batch-link-date"
                type="date"
                value={linkDate}
                onChange={(e) => setLinkDate(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Label className="text-xs text-muted-foreground">Etapa 3 — Unidades</Label>
              {fmt && (
                <div className="flex rounded-md border border-border text-xs">
                  <button
                    type="button"
                    className={`px-3 py-1.5 ${mode === "grid" ? "bg-accent font-medium" : ""}`}
                    onClick={() => {
                      setMode("grid");
                      setReport(null);
                    }}
                  >
                    Grade
                  </button>
                  <button
                    type="button"
                    className={`px-3 py-1.5 ${mode === "text" ? "bg-accent font-medium" : ""}`}
                    onClick={() => {
                      setMode("text");
                      setReport(null);
                    }}
                  >
                    Texto
                  </button>
                </div>
              )}
            </div>

            {mode === "grid" && fmt ? (
              <>
                <p className="text-xs text-muted-foreground">
                  Uma linha por unidade, uma coluna por campo. Cole direto da planilha (linhas e
                  colunas são reconhecidas e células vazias mantêm sua posição). * obrigatório · 🔗
                  precisa ser link http(s).
                </p>
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-max min-w-full text-sm">
                    <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-2 py-1.5">#</th>
                        {fmt.fields.map((f, i) => (
                          <th key={i} className="whitespace-nowrap px-2 py-1.5">
                            {f.label}
                            {f.required ? " *" : ""}
                            {f.kind === "link" ? " 🔗" : ""}
                          </th>
                        ))}
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, ri) => (
                        <tr key={ri} className="border-t border-border">
                          <td className="px-2 py-1 text-xs text-muted-foreground">{ri + 1}</td>
                          {r.map((c, ci) => (
                            <td key={ci} className="px-1 py-1">
                              <input
                                aria-label={`${fmt.fields[ci]!.label} da unidade ${ri + 1}`}
                                className={cellCls}
                                value={c}
                                onChange={(e) => setCell(ri, ci, e.target.value)}
                                onPaste={onPaste}
                              />
                            </td>
                          ))}
                          <td className="px-1 py-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive"
                              disabled={rows.length <= 1}
                              onClick={() => removeRow(ri)}
                            >
                              Remover
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div>
                  <Button size="sm" variant="outline" onClick={addRow}>
                    Adicionar unidade
                  </Button>
                </div>
              </>
            ) : (
              <>
                {fmt && (
                  <p className="text-xs text-muted-foreground">
                    Padrão deste produto: campos separados por <code>{fmt.separator}</code> e{" "}
                    <b>uma linha em branco entre uma unidade e a próxima</b>. Cada unidade fica em
                    uma única linha; se um valor contiver o separador ou ocupar mais de uma linha, a
                    importação é bloqueada — use a grade.
                  </p>
                )}
                <Textarea
                  rows={8}
                  value={units}
                  onChange={(e) => {
                    setUnits(e.target.value);
                    setReport(null);
                  }}
                  placeholder={
                    fmt
                      ? fmt.fields.length === 4 && fmt.separator === " - "
                        ? `ID001 - Nome da unidade A - https://example.com/a/1 - https://example.com/a/2\n\nID002 - Nome da unidade B - https://example.com/b/1 - https://example.com/b/2`
                        : `campo1${fmt.separator}campo2\n\ncampo1${fmt.separator}campo2`
                      : "conta1@exemplo.com|senha\nconta2@exemplo.com|senha"
                  }
                />
              </>
            )}
          </div>

          {mapping && (
            <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
              <p className="font-medium">
                Cabeçalhos detectados na colagem — confirme o mapeamento:
              </p>
              <ul className="mt-1 text-xs">
                {mapping.headers.map((h, i) => (
                  <li key={i}>
                    Coluna recebida “{h}” → campo “{fmt?.fields[mapping.order[i]!]?.label}”
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={confirmMapping}>
                  Confirmar mapeamento
                </Button>
                <Button size="sm" variant="outline" onClick={() => setMapping(null)}>
                  Cancelar colagem
                </Button>
              </div>
            </div>
          )}

          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">Etapa 4 — Prévia e confirmação</Label>
            <Button
              variant="outline"
              onClick={() => analyse.mutate()}
              disabled={!ready || analyse.isPending}
            >
              {analyse.isPending ? "Analisando..." : "Analisar antes de importar"}
            </Button>
            {report && (
              <div className="rounded-md border border-border bg-background p-3 text-sm">
                <p>
                  {report.total} unidade(s) reconhecida(s) ·{" "}
                  {report.invalid.length > 0
                    ? "nenhuma será importada enquanto houver problemas."
                    : `${report.importable} será(ão) importada(s).`}
                </p>
                <p className="text-muted-foreground">
                  Duplicadas no envio: {report.duplicatesInFile} · Já no estoque:{" "}
                  {report.alreadyInStock} · Inválidas: {report.invalid.length}
                </p>
                {report.sample.length > 0 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Amostra mascarada: {report.sample.join(", ")}
                  </p>
                )}
                {report.invalid.slice(0, 8).map((i, idx) => (
                  <p key={idx} className="text-xs text-destructive">
                    {i.reason}
                  </p>
                ))}
                {report.invalid.length > 0 && (
                  <p className="mt-1 text-xs text-destructive">
                    Corrija os problemas acima: a confirmação fica bloqueada e nada é gravado
                    parcialmente.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => save.mutate()} disabled={!canImport}>
            {save.isPending ? "Importando..." : "Confirmar e importar lote"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
