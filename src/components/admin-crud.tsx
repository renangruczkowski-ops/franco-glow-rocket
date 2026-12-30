import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { deleteRecord, listRecords, saveRecord } from "@/lib/admin-records.functions";

export type AdminField = {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "money" | "switch" | "select" | "datetime" | "json";
  options?: Array<{ value: string; label: string }>;
  help?: string;
  full?: boolean;
};

export type AdminColumn = {
  key: string;
  label: string;
  kind?: "text" | "money" | "bool" | "date" | "badge";
};

type Row = Record<string, unknown>;

export const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function renderCell(row: Row, column: AdminColumn) {
  const value = row[column.key];
  if (column.kind === "money") return brl(Number(value ?? 0));
  if (column.kind === "bool")
    return value ? <Badge>Sim</Badge> : <Badge variant="secondary">Não</Badge>;
  if (column.kind === "date") return value ? new Date(String(value)).toLocaleString("pt-BR") : "—";
  if (column.kind === "badge") return <StatusBadge value={String(value ?? "—")} />;
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

const STATUS_TONE: Record<string, string> = {
  active: "border-success/40 bg-success/10 text-success",
  ativo: "border-success/40 bg-success/10 text-success",
  paid: "border-success/40 bg-success/10 text-success",
  pago: "border-success/40 bg-success/10 text-success",
  approved: "border-success/40 bg-success/10 text-success",
  delivered: "border-success/40 bg-success/10 text-success",
  pending: "border-warning/40 bg-warning/10 text-warning",
  pendente: "border-warning/40 bg-warning/10 text-warning",
  draft: "border-warning/40 bg-warning/10 text-warning",
  sandbox: "border-warning/40 bg-warning/10 text-warning",
  error: "border-destructive/40 bg-destructive/10 text-destructive",
  blocked: "border-destructive/40 bg-destructive/10 text-destructive",
  bloqueado: "border-destructive/40 bg-destructive/10 text-destructive",
  failed: "border-destructive/40 bg-destructive/10 text-destructive",
  rejected: "border-destructive/40 bg-destructive/10 text-destructive",
};

const STATUS_LABEL: Record<string, string> = {
  active: "Ativo",
  pending: "Pendente",
  draft: "Rascunho",
  paid: "Pago",
  delivered: "Entregue",
  error: "Erro",
  blocked: "Bloqueado",
  failed: "Falhou",
  approved: "Aprovado",
  rejected: "Recusado",
  not_configured: "Não configurado",
  sandbox: "Teste",
  production: "Produção",
  hidden: "Oculto",
  inactive: "Inativo",
};

export function StatusBadge({ value }: { value: string }) {
  const key = value.toLowerCase();
  return (
    <Badge variant="outline" className={STATUS_TONE[key] ?? ""}>
      {STATUS_LABEL[key] ?? value}
    </Badge>
  );
}

function toForm(row: Row | null, fields: AdminField[]) {
  const form: Record<string, string | boolean> = {};
  for (const field of fields) {
    const value = row?.[field.key];
    if (field.type === "switch") form[field.key] = Boolean(value ?? true);
    else if (field.type === "money")
      form[field.key] = value === null || value === undefined ? "" : String(Number(value) / 100);
    else if (field.type === "json")
      form[field.key] = value === null || value === undefined ? "" : JSON.stringify(value, null, 2);
    else if (field.type === "datetime") form[field.key] = value ? String(value).slice(0, 16) : "";
    else form[field.key] = value === null || value === undefined ? "" : String(value);
  }
  return form;
}

export function AdminCrud({
  table,
  fields,
  columns,
  searchKeys,
  emptyLabel = "Nenhum registro.",
  allowCreate = true,
  allowDelete = true,
  queryKey,
}: {
  table: string;
  fields: AdminField[];
  columns: AdminColumn[];
  searchKeys: string[];
  emptyLabel?: string;
  allowCreate?: boolean;
  allowDelete?: boolean;
  queryKey?: string;
}) {
  const fetchRecords = useServerFn(listRecords);
  const persist = useServerFn(saveRecord);
  const remove = useServerFn(deleteRecord);
  const queryClient = useQueryClient();
  const key = ["admin-records", queryKey ?? table];
  const { data, isLoading, isError, error } = useQuery({
    queryKey: key,
    queryFn: () => fetchRecords({ data: { table } }),
  });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: key });

  const save = useMutation({
    mutationFn: () => {
      const values: Record<string, unknown> = {};
      for (const field of fields) {
        const raw = form[field.key];
        if (field.type === "switch") values[field.key] = Boolean(raw);
        else if (field.type === "money")
          values[field.key] = raw === "" ? null : Math.round(Number(raw) * 100);
        else if (field.type === "number") values[field.key] = raw === "" ? null : Number(raw);
        else if (field.type === "json")
          values[field.key] = raw === "" ? null : JSON.parse(String(raw));
        else values[field.key] = raw === "" ? null : String(raw);
      }
      const id = editing ? String(editing["id"]) : undefined;
      return persist({ data: { table, ...(id ? { id } : {}), values } });
    },
    onSuccess: () => {
      toast.success("Registro salvo.");
      setOpen(false);
      void invalidate();
    },
    onError: (cause: Error) => toast.error(cause.message),
  });

  const destroy = useMutation({
    mutationFn: (id: string) => remove({ data: { table, id, reason: "Exclusão pelo Admin" } }),
    onSuccess: () => {
      toast.success("Registro excluído.");
      void invalidate();
    },
    onError: (cause: Error) => toast.error(cause.message),
  });

  const rows = useMemo(() => {
    const list = (data ?? []) as Row[];
    if (!search.trim()) return list;
    const term = search.toLowerCase();
    return list.filter((row) =>
      searchKeys.some((k) =>
        String(row[k] ?? "")
          .toLowerCase()
          .includes(term),
      ),
    );
  }, [data, search, searchKeys]);

  const pageSize = 12;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function openForm(row: Row | null) {
    setEditing(row);
    setForm(toForm(row, fields));
    setOpen(true);
  }

  if (isError)
    return (
      <p className="rounded-md border border-border bg-surface p-5 text-sm text-muted-foreground">
        {(error as Error).message}
      </p>
    );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Buscar"
          className="max-w-xs"
        />
        {allowCreate && (
          <Button size="sm" onClick={() => openForm(null)}>
            <Plus className="mr-2 size-4" />
            Adicionar
          </Button>
        )}
        <span className="text-sm text-muted-foreground">{rows.length} registro(s)</span>
      </div>
      {isLoading ? (
        <Skeleton className="mt-5 h-64 w-full" />
      ) : (
        <div className="mt-5 overflow-x-auto rounded-lg border border-border bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column.key}>{column.label}</TableHead>
                ))}
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((row) => (
                <TableRow key={String(row["id"])}>
                  {columns.map((column) => (
                    <TableCell key={column.key} className="max-w-[260px] truncate text-sm">
                      {renderCell(row, column)}
                    </TableCell>
                  ))}
                  <TableCell className="text-right whitespace-nowrap">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openForm(row)}
                      aria-label="Editar"
                    >
                      <Pencil className="mr-1 size-4" />
                      Editar
                    </Button>
                    {allowDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Excluir"
                        onClick={() => destroy.mutate(String(row["id"]))}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={columns.length + 1}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    {emptyLabel}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {pageCount > 1 && (
        <div className="mt-4 flex items-center justify-end gap-3">
          <span className="text-sm text-muted-foreground">
            Página {currentPage} de {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            Próxima
          </Button>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar registro" : "Novo registro"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => (
              <div
                key={field.key}
                className={`grid gap-2 ${field.full || field.type === "textarea" || field.type === "json" ? "sm:col-span-2" : ""}`}
              >
                <Label className="text-xs text-muted-foreground">{field.label}</Label>
                {field.type === "switch" ? (
                  <Switch
                    checked={Boolean(form[field.key])}
                    onCheckedChange={(checked) => setForm({ ...form, [field.key]: checked })}
                  />
                ) : field.type === "textarea" || field.type === "json" ? (
                  <Textarea
                    rows={field.type === "json" ? 5 : 3}
                    value={String(form[field.key] ?? "")}
                    onChange={(event) => setForm({ ...form, [field.key]: event.target.value })}
                  />
                ) : field.type === "select" ? (
                  <select
                    className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                    value={String(form[field.key] ?? "")}
                    onChange={(event) => setForm({ ...form, [field.key]: event.target.value })}
                  >
                    <option value="">Selecione</option>
                    {(field.options ?? []).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    type={
                      field.type === "number" || field.type === "money"
                        ? "number"
                        : field.type === "datetime"
                          ? "datetime-local"
                          : "text"
                    }
                    step={field.type === "money" ? "0.01" : undefined}
                    value={String(form[field.key] ?? "")}
                    onChange={(event) => setForm({ ...form, [field.key]: event.target.value })}
                  />
                )}
                {field.help && <p className="text-xs text-muted-foreground">{field.help}</p>}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
