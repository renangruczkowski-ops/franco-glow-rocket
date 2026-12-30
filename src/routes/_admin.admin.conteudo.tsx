import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { LayoutTemplate, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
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
import { deleteBanner, listBanners, saveBanner } from "@/lib/admin-catalog.functions";

export const Route = createFileRoute("/_admin/admin/conteudo")({
  head: () => ({
    meta: [
      { title: "Conteúdo | Admin Franco" },
      { name: "description", content: "Banners e conteúdo da Home." },
      { property: "og:title", content: "Conteúdo | Admin Franco" },
      { property: "og:description", content: "Banners e conteúdo da Home." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ContentPage,
});

type FormState = {
  id?: string;
  eyebrow: string;
  title: string;
  description: string;
  ctaLabel: string;
  destination: string;
  sortOrder: string;
  active: boolean;
  startsAt: string;
  endsAt: string;
};
const empty: FormState = {
  eyebrow: "",
  title: "",
  description: "",
  ctaLabel: "Abrir catálogo",
  destination: "/loja",
  sortOrder: "0",
  active: true,
  startsAt: "",
  endsAt: "",
};
const iso = (value: string) => (value === "" ? null : new Date(value).toISOString());
const fmt = (value: string | null) => (value ? new Date(value).toLocaleString("pt-BR") : "—");

function ContentPage() {
  const fetchBanners = useServerFn(listBanners);
  const persist = useServerFn(saveBanner);
  const remove = useServerFn(deleteBanner);
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-banners"],
    queryFn: () => fetchBanners(),
  });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(empty);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-banners"] });
  const save = useMutation({
    mutationFn: () =>
      persist({
        data: {
          id: form.id,
          eyebrow: form.eyebrow.trim(),
          title: form.title.trim(),
          description: form.description.trim(),
          ctaLabel: form.ctaLabel.trim(),
          destination: form.destination.trim() || "/loja",
          sortOrder: Number(form.sortOrder) || 0,
          active: form.active,
          startsAt: iso(form.startsAt),
          endsAt: iso(form.endsAt),
        },
      }),
    onSuccess: () => {
      toast.success(form.id ? "Banner atualizado." : "Banner criado.");
      setOpen(false);
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const destroy = useMutation({
    mutationFn: (id: string) => remove({ data: { id, reason: "Remoção pelo Admin" } }),
    onSuccess: () => {
      toast.success("Banner removido.");
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const banners = data ?? [];
  const now = Date.now();
  const state = (banner: (typeof banners)[number]) => {
    if (!banner.active) return <Badge variant="secondary">Inativo</Badge>;
    if (banner.starts_at && new Date(banner.starts_at).getTime() > now)
      return <Badge variant="outline">Agendado</Badge>;
    if (banner.ends_at && new Date(banner.ends_at).getTime() < now)
      return <Badge variant="outline">Expirado</Badge>;
    return <Badge>No ar</Badge>;
  };

  return (
    <AdminSection
      eyebrow="Conteúdo"
      title="Banners do cliente logado"
      description="Controle os banners exibidos para clientes logados, com agendamento e ordem de exibição. Visualizações e cliques aparecem em Analytics."
      icon={LayoutTemplate}
    >
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Button
          onClick={() => {
            setForm(empty);
            setOpen(true);
          }}
        >
          <Plus className="mr-2 size-4" />
          Novo banner
        </Button>
        <span className="text-sm text-muted-foreground">{banners.length} banner(s)</span>
      </div>

      {isError && (
        <div className="mt-6">
          <QueryErrorState
            error={error}
            onRetry={() => void refetch()}
            retrying={isFetching}
            what="os banners"
          />
        </div>
      )}

      {isLoading ? (
        <Skeleton className="mt-6 h-72 w-full" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-border bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Banner</TableHead>
                <TableHead>Destino</TableHead>
                <TableHead>Exibição</TableHead>
                <TableHead>Ordem</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {banners.map((banner) => (
                <TableRow key={banner.id}>
                  <TableCell className="max-w-sm">
                    <p className="truncate font-medium">{banner.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{banner.eyebrow}</p>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {banner.destination}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {fmt(banner.starts_at)} → {fmt(banner.ends_at)}
                  </TableCell>
                  <TableCell>{banner.sort_order}</TableCell>
                  <TableCell>{state(banner)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Editar"
                      onClick={() => {
                        setForm({
                          id: banner.id,
                          eyebrow: banner.eyebrow,
                          title: banner.title,
                          description: banner.description ?? "",
                          ctaLabel: banner.cta_label,
                          destination: banner.destination ?? "/loja",
                          sortOrder: String(banner.sort_order),
                          active: banner.active,
                          startsAt: (banner.starts_at ?? "").slice(0, 16),
                          endsAt: (banner.ends_at ?? "").slice(0, 16),
                        });
                        setOpen(true);
                      }}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Remover"
                      onClick={() => destroy.mutate(banner.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {banners.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    Nenhum banner cadastrado. A Home usa o conteúdo padrão até você criar o
                    primeiro.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar banner" : "Novo banner"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Chapéu">
              <Input
                value={form.eyebrow}
                onChange={(e) => setForm({ ...form, eyebrow: e.target.value })}
              />
            </Field>
            <Field label="Texto do botão">
              <Input
                value={form.ctaLabel}
                onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })}
              />
            </Field>
            <Field label="Título" full>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>
            <Field label="Descrição" full>
              <Textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </Field>
            <Field label="Destino">
              <Input
                value={form.destination}
                onChange={(e) => setForm({ ...form, destination: e.target.value })}
              />
            </Field>
            <Field label="Ordem">
              <Input
                type="number"
                value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
              />
            </Field>
            <Field label="Começa em">
              <Input
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
              />
            </Field>
            <Field label="Termina em">
              <Input
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
              />
            </Field>
            <div className="flex items-center gap-3 sm:col-span-2">
              <Switch
                id="banner-active"
                checked={form.active}
                onCheckedChange={(v) => setForm({ ...form, active: v })}
              />
              <Label htmlFor="banner-active">Banner ativo</Label>
            </div>
            <div className="rounded-md border border-border bg-background p-4 sm:col-span-2">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Pré-visualização
              </p>
              <p className="mt-2 text-xs font-semibold uppercase text-brand-light">
                {form.eyebrow || "Chapéu"}
              </p>
              <p className="font-display text-xl font-semibold">
                {form.title || "Título do banner"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {form.description || "Descrição do banner."}
              </p>
              <Button className="mt-3" size="sm" type="button">
                {form.ctaLabel || "Botão"}
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminSection>
  );
}

function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <div className={`grid gap-2 ${full ? "sm:col-span-2" : ""}`}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
