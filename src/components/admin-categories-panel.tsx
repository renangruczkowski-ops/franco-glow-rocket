import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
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
import {
  listCategoriesAdmin,
  saveCategoryFull,
  setCategoryVisibility,
} from "@/lib/admin-catalog.functions";
import { STOREFRONT_QUERY_KEY } from "@/lib/storefront";

type Form = {
  id?: string;
  name: string;
  slug: string;
  description: string;
  iconKey: string;
  sortOrder: string;
  visible: boolean;
};
const empty: Form = {
  name: "",
  slug: "",
  description: "",
  iconKey: "",
  sortOrder: "0",
  visible: true,
};
const slugify = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function CategoriesPanel() {
  const fetchAll = useServerFn(listCategoriesAdmin);
  const persist = useServerFn(saveCategoryFull);
  const toggle = useServerFn(setCategoryVisibility);
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-categories"],
    queryFn: () => fetchAll(),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin-categories"] });
    void qc.invalidateQueries({ queryKey: ["admin-catalog-page"] });
    void qc.invalidateQueries({ queryKey: STOREFRONT_QUERY_KEY });
  };

  const save = useMutation({
    mutationFn: (f: Form) =>
      persist({
        data: {
          id: f.id,
          name: f.name.trim(),
          slug: f.slug.trim(),
          description: f.description,
          iconKey: f.iconKey,
          sortOrder: Number(f.sortOrder) || 0,
          visible: f.visible,
        },
      }),
    onSuccess: () => {
      toast.success("Categoria salva.");
      setForm(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const vis = useMutation({
    mutationFn: (i: { id: string; visible: boolean }) => toggle({ data: i }),
    onSuccess: (_r, i) => {
      toast.success(
        i.visible
          ? "Categoria visível para clientes."
          : "Categoria oculta: seus produtos saem da vitrine.",
      );
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = (data ?? []).filter(
    (c) => !search || `${c.name} ${c.slug}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar categoria"
          className="max-w-sm"
        />
        <Button onClick={() => setForm(empty)}>
          <Plus className="mr-2 size-4" />
          Nova categoria
        </Button>
        <span className="text-sm text-muted-foreground">{data?.length ?? 0} categoria(s)</span>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Uma categoria oculta some dos menus e filtros; seus produtos só reaparecem quando a
        categoria e o produto estiverem visíveis.
      </p>
      {isError && (
        <p className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
          Não foi possível carregar as categorias.
        </p>
      )}
      {isLoading ? (
        <Skeleton className="mt-6 h-64 w-full" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-border bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ordem</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead>Produtos</TableHead>
                <TableHead>Visível para clientes</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>{c.sort_order}</TableCell>
                  <TableCell>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground">/{c.slug}</p>
                    {(!c.visible || !c.active) && (
                      <Badge variant="outline" className="mt-1 border-warning/50 text-warning">
                        Oculta para clientes
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {c.productCount} ({c.visibleCount} visíveis)
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={c.visible}
                      disabled={vis.isPending}
                      aria-label={`Visível para clientes: ${c.name}`}
                      onCheckedChange={(v) => vis.mutate({ id: c.id, visible: v })}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Editar"
                      onClick={() =>
                        setForm({
                          id: c.id,
                          name: c.name,
                          slug: c.slug,
                          description: c.description ?? "",
                          iconKey: c.icon_key ?? "",
                          sortOrder: String(c.sort_order),
                          visible: c.visible,
                        })
                      }
                    >
                      <Pencil className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    Nenhuma categoria encontrada.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={form !== null} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar categoria" : "Nova categoria"}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label>Nome</Label>
                <Input
                  value={form.name}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      name: e.target.value,
                      slug: form.id ? form.slug : slugify(e.target.value),
                    })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label>Endereço (links antigos continuam funcionando)</Label>
                <Input
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: slugify(e.target.value) })}
                />
              </div>
              <div className="grid gap-2">
                <Label>Ordem de exibição (menor aparece antes)</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.sortOrder}
                  onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label>Ícone (opcional: facebook, instagram, google, tiktok, proxy…)</Label>
                <Input
                  value={form.iconKey}
                  onChange={(e) => setForm({ ...form, iconKey: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label>Descrição</Label>
                <Textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>
              <div className="flex items-center gap-3">
                <Switch
                  id="cat-visible"
                  checked={form.visible}
                  onCheckedChange={(v) => setForm({ ...form, visible: v })}
                />
                <Label htmlFor="cat-visible">Visível para clientes</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setForm(null)}>
              Cancelar
            </Button>
            <Button disabled={save.isPending} onClick={() => form && save.mutate(form)}>
              {save.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
