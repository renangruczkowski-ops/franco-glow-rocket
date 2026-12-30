import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowDown, ArrowUp, LayoutTemplate, Pencil, Plus, Trash2 } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  adminListHomeBanners,
  deleteHomeBanner,
  moveHomeBanner,
  saveHomeBanner,
  type HomeBanner,
} from "@/lib/home-banners.functions";
import { HOME_BANNERS_QUERY } from "@/lib/home-banners";
import { useStorefront } from "@/lib/storefront";

export const Route = createFileRoute("/_admin/admin/banners-home")({
  head: () => ({
    meta: [
      { title: "Banners da Home | Admin Franco" },
      { name: "description", content: "Edite o carrossel da página inicial exibido a visitantes." },
      { property: "og:title", content: "Banners da Home | Admin Franco" },
      { property: "og:description", content: "Carrossel da página inicial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: HomeBannersAdmin,
});

type Draft = Omit<HomeBanner, "id" | "sort_order"> & { id?: string };
const EMPTY: Draft = {
  eyebrow: "",
  title: "",
  body: "",
  cta_label: "Conferir ativos",
  category_slug: "",
  active: true,
  image_url: null,
};

function HomeBannersAdmin() {
  const list = useServerFn(adminListHomeBanners);
  const save = useServerFn(saveHomeBanner);
  const move = useServerFn(moveHomeBanner);
  const remove = useServerFn(deleteHomeBanner);
  const qc = useQueryClient();
  const categories = useStorefront().data?.categories ?? [];
  const [draft, setDraft] = useState<Draft | null>(null);
  const q = useQuery({ queryKey: ["admin-home-banners"], queryFn: () => list() });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin-home-banners"] });
    void qc.invalidateQueries({ queryKey: HOME_BANNERS_QUERY });
  };
  const onError = (e: Error) => toast.error(e.message);
  const saveM = useMutation({
    mutationFn: (d: Draft) => save({ data: d }),
    onSuccess: () => {
      toast.success("Banner salvo.");
      setDraft(null);
      refresh();
    },
    onError,
  });
  const toggleM = useMutation({
    mutationFn: (b: HomeBanner) => save({ data: { ...b, active: !b.active } }),
    onSuccess: refresh,
    onError,
  });
  const moveM = useMutation({
    mutationFn: (d: { id: string; direction: "up" | "down" }) => move({ data: d }),
    onSuccess: refresh,
    onError,
  });
  const delM = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Banner removido.");
      refresh();
    },
    onError,
  });
  const rows = q.data ?? [];
  const busy = saveM.isPending || toggleM.isPending || moveM.isPending || delM.isPending;

  return (
    <AdminSection
      icon={LayoutTemplate}
      eyebrow="Conteúdo"
      title="Banners da Home (visitantes)"
      description="Carrossel da página inicial mostrado a visitantes. Os banners do cliente logado ficam em Conteúdo > Banners do cliente logado."
    >
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setDraft({ ...EMPTY })}>
          <Plus /> Novo banner
        </Button>
      </div>
      {q.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : q.isError ? (
        <QueryErrorState
          error={q.error}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
          what="os banners"
        />
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
          Nenhum banner cadastrado. A Home mostra só o foguete até você criar um.
        </p>
      ) : (
        <ol className="space-y-2">
          {rows.map((b, i) => (
            <li
              key={b.id}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-3"
            >
              <span className="w-6 text-center text-sm text-muted-foreground">{i + 1}</span>
              {b.image_url && (
                <img src={b.image_url} alt="" className="h-12 w-12 rounded-md object-cover" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-brand-light">{b.eyebrow}</p>
                <p className="truncate font-medium">{b.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  Botão "{b.cta_label}" → {b.category_slug ? `Loja / ${b.category_slug}` : "Loja"}
                </p>
              </div>
              <Badge variant={b.active ? "default" : "secondary"}>
                {b.active ? "Ativo" : "Inativo"}
              </Badge>
              <Switch
                aria-label={`Ativar ${b.title}`}
                checked={b.active}
                disabled={busy}
                onCheckedChange={() => toggleM.mutate(b)}
              />
              <Button
                size="icon"
                variant="ghost"
                aria-label="Subir"
                disabled={busy || i === 0}
                onClick={() => moveM.mutate({ id: b.id, direction: "up" })}
              >
                <ArrowUp />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Descer"
                disabled={busy || i === rows.length - 1}
                onClick={() => moveM.mutate({ id: b.id, direction: "down" })}
              >
                <ArrowDown />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Editar"
                onClick={() => setDraft({ ...b })}
              >
                <Pencil />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Remover"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Remover este banner?")) delM.mutate(b.id);
                }}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ol>
      )}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Editar banner" : "Novo banner"}</DialogTitle>
          </DialogHeader>
          {draft && (
            <form
              id="banner-form"
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveM.mutate(draft);
              }}
            >
              <div>
                <Label htmlFor="b-eyebrow">Etiqueta</Label>
                <Input
                  id="b-eyebrow"
                  required
                  maxLength={60}
                  value={draft.eyebrow}
                  onChange={(e) => setDraft({ ...draft, eyebrow: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="b-title">Título</Label>
                <Input
                  id="b-title"
                  required
                  maxLength={120}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="b-body">Texto</Label>
                <Textarea
                  id="b-body"
                  maxLength={300}
                  value={draft.body}
                  onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="b-cta">Texto do botão</Label>
                <Input
                  id="b-cta"
                  required
                  maxLength={40}
                  value={draft.cta_label}
                  onChange={(e) => setDraft({ ...draft, cta_label: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="b-cat">Destino do botão</Label>
                <select
                  id="b-cat"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.category_slug}
                  onChange={(e) => setDraft({ ...draft, category_slug: e.target.value })}
                >
                  <option value="">Loja (todas as categorias)</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  {draft.category_slug && !categories.some((c) => c.id === draft.category_slug) && (
                    <option value={draft.category_slug}>{draft.category_slug}</option>
                  )}
                </select>
              </div>
              <div>
                <Label htmlFor="b-img">Imagem quadrada (URL do CDN, opcional)</Label>
                <Input
                  id="b-img"
                  maxLength={500}
                  placeholder="/__l5e/assets-v1/..."
                  value={draft.image_url ?? ""}
                  onChange={(e) => setDraft({ ...draft, image_url: e.target.value || null })}
                />
                {draft.image_url && (
                  <img
                    src={draft.image_url}
                    alt="Prévia da arte"
                    className="mt-2 h-24 w-24 rounded-md border border-border object-cover"
                  />
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  Com imagem, a arte preenche o cartão e o texto vira alternativa.
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={draft.active}
                  onCheckedChange={(v) => setDraft({ ...draft, active: v })}
                />{" "}
                Ativo na Home
              </label>
            </form>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
            <Button type="submit" form="banner-form" disabled={saveM.isPending}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminSection>
  );
}
