import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp, Eye, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { saveSetting } from "@/lib/admin-records.functions";
import {
  HOME_ORDER_KEY,
  HOME_SECTIONS,
  moveItem,
  parseHomeOrder,
  type HomeSectionId,
} from "@/lib/home-order";
import { siteSettingsQueryOptions, useSiteSettings } from "@/lib/site-config";

const labelOf = (id: HomeSectionId) => HOME_SECTIONS.find((s) => s.id === id)?.label ?? id;

/** Ordem das seções da Home: rascunho → prévia → salvar (ou cancelar sem mudar a Home pública). */
export function AdminHomeOrder() {
  const settings = useSiteSettings();
  const published = parseHomeOrder(settings[HOME_ORDER_KEY]);
  const publishedKey = published.join(",");
  const [draft, setDraft] = useState<HomeSectionId[]>(published);
  const [preview, setPreview] = useState(false);
  const qc = useQueryClient();
  const save = useServerFn(saveSetting);
  useEffect(() => {
    setDraft(parseHomeOrder(publishedKey));
  }, [publishedKey]);
  const dirty = draft.join(",") !== publishedKey;

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          key: HOME_ORDER_KEY,
          value: draft.join(","),
          group: "home",
          label: "Ordem das seções da Home",
          isPublic: true,
        },
      }),
    onSuccess: async () => {
      setPreview(false);
      await qc.invalidateQueries({ queryKey: siteSettingsQueryOptions.queryKey });
      toast.success("Nova ordem aplicada na Home.");
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar."),
  });

  return (
    <section className="mb-8 rounded-lg border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold">Ordem das seções da Home</h2>
          <p className="text-xs text-muted-foreground">
            O banner/boas-vindas fica sempre no topo. As mudanças só valem na Home depois de salvar.
          </p>
        </div>
        {dirty && (
          <Badge variant="outline" className="border-warning/50 text-warning">
            Alterações não salvas
          </Badge>
        )}
      </div>
      <ol className="mt-4 grid gap-2">
        {draft.map((id, i) => (
          <li
            key={id}
            className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            <span className="w-6 text-xs text-muted-foreground">{i + 1}º</span>
            <span className="flex-1">{labelOf(id)}</span>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Subir ${labelOf(id)}`}
              disabled={i === 0}
              onClick={() => setDraft((d) => moveItem(d, i, -1))}
            >
              <ArrowUp className="size-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Descer ${labelOf(id)}`}
              disabled={i === draft.length - 1}
              onClick={() => setDraft((d) => moveItem(d, i, 1))}
            >
              <ArrowDown className="size-4" />
            </Button>
          </li>
        ))}
      </ol>
      {preview && (
        <div
          aria-label="Prévia da Home"
          className="mt-4 rounded-md border border-dashed border-brand/60 p-3"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-brand-light">
            Prévia (ainda não publicada)
          </p>
          <div className="grid gap-1.5">
            <div className="rounded bg-accent px-3 py-3 text-xs text-muted-foreground">
              Banner / boas-vindas (fixo)
            </div>
            {draft.map((id) => (
              <div
                key={id}
                className="rounded border border-border bg-background px-3 py-3 text-xs"
              >
                {labelOf(id)}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setPreview((p) => !p)}>
          <Eye className="mr-1 size-4" />
          {preview ? "Fechar prévia" : "Ver prévia"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!dirty || mutation.isPending}
          onClick={() => {
            setDraft(published);
            setPreview(false);
          }}
        >
          <RotateCcw className="mr-1 size-4" />
          Cancelar
        </Button>
        <Button size="sm" disabled={!dirty || mutation.isPending} onClick={() => mutation.mutate()}>
          <Save className="mr-1 size-4" />
          Salvar e aplicar
        </Button>
      </div>
    </section>
  );
}
