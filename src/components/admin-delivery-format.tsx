import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createDeliveryFormatModel,
  deleteDeliveryFormatModel,
  listDeliveryFormatModels,
} from "@/lib/delivery-format.functions";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { unitFields } from "@/lib/customer-units";

export type FormatField = {
  label: string;
  protected: boolean;
  required: boolean;
  kind: "text" | "link";
};

/**
 * Rascunho do formato das unidades, editado e salvo separadamente do catálogo.
 */
export type FormatDraft = {
  unitType: string;
  separator: string;
  unitSeparator: string;
  fields: FormatField[];
  confirmed: boolean;
  sample: string;
};

export const emptyFormatDraft: FormatDraft = {
  unitType: "",
  separator: "|",
  unitSeparator: "",
  fields: [],
  confirmed: false,
  sample: "",
};

/** Rascunho pronto para salvar: sem campos, ou todos com nome. */
export function formatDraftValid(d: FormatDraft): boolean {
  return d.fields.length === 0 || d.fields.every((f) => f.label.trim().length > 0);
}

/** Há algo para gravar? (campos definidos) */
export function formatDraftHasContent(d: FormatDraft): boolean {
  return d.fields.length > 0;
}

/**
 * Modelos prontos: aplicar um modelo a um produto é sempre uma escolha explícita do administrador
 * (botão abaixo) e só vale depois da confirmação. Nenhum modelo é aplicado automaticamente.
 * Google: 4 campos informados pelo dono (GMAIL, SENHA, COD2FA, ID GOOGLE) — "UNI" e a coluna
 * sem nome da planilha não são campos e nunca entram no formato. O modelo serve apenas como
 * prévia: aplicá-lo a qualquer produto Google exige confirmação explícita do dono dos campos
 * e do separador, e cada produto Google com estrutura diferente tem formato próprio.
 */
export const FORMAT_MODELS: Record<
  string,
  { unitType: string; separator: string; unitSeparator: string | null; fields: FormatField[] }
> = {
  bm: {
    unitType: "BM",
    separator: " - ",
    unitSeparator: null,
    fields: [
      { label: "ID da BM", protected: false, required: true, kind: "text" },
      { label: "Nome da BM", protected: false, required: true, kind: "text" },
      { label: "Link 1", protected: true, required: true, kind: "link" },
      { label: "Link 2", protected: true, required: true, kind: "link" },
    ],
  },
  perfil: {
    unitType: "Perfil",
    separator: "|",
    unitSeparator: null,
    fields: [
      { label: "ID", protected: false, required: true, kind: "text" },
      { label: "E-mail", protected: false, required: true, kind: "text" },
      { label: "Senha do e-mail", protected: true, required: true, kind: "text" },
      { label: "Senha do perfil", protected: true, required: true, kind: "text" },
      { label: "Código 2FA", protected: true, required: true, kind: "text" },
      { label: "Cookies", protected: true, required: true, kind: "text" },
      { label: "Acesso ao e-mail", protected: true, required: true, kind: "text" },
    ],
  },
  google: {
    unitType: "Conta Google",
    separator: "|",
    unitSeparator: null,
    fields: [
      { label: "GMAIL", protected: false, required: true, kind: "text" },
      { label: "SENHA", protected: true, required: true, kind: "text" },
      { label: "COD2FA", protected: true, required: true, kind: "text" },
      { label: "ID GOOGLE", protected: false, required: true, kind: "text" },
    ],
  },
};

/**
 * Editor controlado do formato das unidades; o diálogo pai salva somente o formato.
 */
export function ProductFormatFields({
  value: d,
  onChange,
  status,
}: {
  value: FormatDraft;
  onChange: (next: FormatDraft) => void;
  status?: { version: number | null; confirmed: boolean } | null | undefined;
}) {
  const set = (patch: Partial<FormatDraft>) => onChange({ ...d, ...patch });
  const listModels = useServerFn(listDeliveryFormatModels);
  const createModel = useServerFn(createDeliveryFormatModel);
  const delModel = useServerFn(deleteDeliveryFormatModel);
  const modelsQ = useQuery({ queryKey: ["delivery-format-models"], queryFn: () => listModels({}) });
  const [modelDialog, setModelDialog] = useState(false);
  const [modelName, setModelName] = useState("");
  const createModelM = useMutation({
    mutationFn: () =>
      createModel({
        data: {
          name: modelName.trim(),
          separator: d.separator,
          unitSeparator: d.unitSeparator.trim() || null,
          unitType: d.unitType.trim() || null,
          fields: d.fields,
        },
      }),
    onSuccess: () => {
      toast.success(
        "Modelo salvo. Ele já aparece na lista de modelos — aplicar a um produto continua exigindo escolha e confirmação.",
      );
      setModelDialog(false);
      setModelName("");
      modelsQ.refetch();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const delModelM = useMutation({
    mutationFn: (id: string) => delModel({ data: { id } }),
    onSuccess: () => {
      toast.success("Modelo removido. Nenhum produto ou formato aplicado foi alterado.");
      modelsQ.refetch();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const applyCustom = (md: {
    name: string;
    unitType: string | null;
    separator: string;
    unitSeparator: string | null;
    fields: Array<{
      label: string;
      protected: boolean;
      required?: boolean;
      kind?: "text" | "link";
    }>;
  }) => {
    set({
      unitType: md.unitType ?? "",
      separator: md.separator,
      unitSeparator: md.unitSeparator ?? "",
      fields: md.fields.map((f) => ({
        label: f.label,
        protected: f.protected !== false,
        required: f.required !== false,
        kind: f.kind === "link" ? "link" : "text",
      })),
      confirmed: false,
    });
    toast.success(
      `Modelo ${md.name} preenchido. Confira e confirme antes de salvar o formato — nada foi aplicado ainda.`,
    );
  };
  const applyModel = (key: keyof typeof FORMAT_MODELS) => {
    const model = FORMAT_MODELS[key];
    if (!model) return;
    set({
      unitType: model.unitType,
      separator: model.separator,
      unitSeparator: model.unitSeparator ?? "",
      fields: model.fields.map((f) => ({ ...f })),
      confirmed: false,
    });
    toast.success(
      `Modelo ${model.unitType} preenchido. Confira e confirme antes de salvar o formato — nada foi aplicado ainda.`,
    );
  };
  const upd = (i: number, v: Partial<FormatField>) =>
    set({ fields: d.fields.map((f, j) => (j === i ? { ...f, ...v } : f)) });
  const move = (i: number, dir: number) => {
    const n = [...d.fields];
    const t = n[i + dir];
    if (!t) return;
    n[i + dir] = n[i]!;
    n[i] = t;
    set({ fields: n });
  };
  const preview = d.sample.trim()
    ? unitFields(d.sample.trim(), { separator: d.separator, fields: d.fields, confirmed: true })
    : null;

  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-muted-foreground">
        Defina como cada unidade deste produto está escrita (ex.:{" "}
        <code>ID - Nome - Link 1 - Link 2</code>), na ordem exata. Isso orienta a importação dos
        lotes e a apresentação em "Ver produto". Mudanças geram uma versão nova sem reinterpretar
        entregas antigas. Categoria organiza o catálogo; o formato é escolhido aqui, produto a
        produto.
      </p>
      {status && (
        <p className="text-xs text-muted-foreground">
          Versão atual salva: v{status.version ?? 1}
          {status.confirmed ? " (confirmada)" : ' (não confirmada — não é usada em "Ver produto")'}.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">
          Preencher com modelo (escolha explícita):
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => applyModel("bm")}>
          Modelo BM
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => applyModel("perfil")}>
          Modelo Perfil
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => applyModel("google")}>
          Modelo Google ADS
        </Button>
        {(modelsQ.data ?? []).map((md) => (
          <span key={md.id} className="inline-flex items-center gap-1">
            <Button type="button" size="sm" variant="outline" onClick={() => applyCustom(md)}>
              {md.name}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="px-1 text-destructive"
              aria-label={`Remover modelo ${md.name}`}
              disabled={delModelM.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    `Remover o modelo "${md.name}"? Formatos já aplicados a produtos não mudam.`,
                  )
                )
                  delModelM.mutate(md.id);
              }}
            >
              ×
            </Button>
          </span>
        ))}
        {modelsQ.isLoading && (
          <span className="text-xs text-muted-foreground">Carregando modelos…</span>
        )}
        {modelsQ.isError && (
          <span className="text-xs text-destructive">Não foi possível carregar os modelos.</span>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setModelDialog(true)}
          disabled={!d.fields.length || d.fields.some((f) => !f.label.trim())}
        >
          Adicionar modelo
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        "Adicionar modelo" salva os campos e separadores da tela atual como um modelo reutilizável.
        Preencha os campos abaixo antes de criar o modelo.
      </p>
      <Dialog open={modelDialog} onOpenChange={setModelDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar modelo</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-xs text-muted-foreground">
              O modelo vai guardar o tipo de unidade, os separadores e os {d.fields.length} campo(s)
              da tela atual ({d.fields.map((f) => f.label).join(", ")}). Salvar o modelo não aplica
              nada a produto nenhum.
            </p>
            <label className="flex items-center gap-2">
              Nome do modelo{" "}
              <Input
                aria-label="Nome do modelo"
                className="h-9 w-64"
                value={modelName}
                maxLength={40}
                placeholder="Ex.: Modelo Instagram"
                onChange={(e) => setModelName(e.target.value)}
              />
            </label>
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={createModelM.isPending || !modelName.trim()}
                onClick={() => createModelM.mutate()}
              >
                {createModelM.isPending ? "Salvando…" : "Salvar modelo"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setModelDialog(false)}>
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          Tipo de unidade{" "}
          <Input
            aria-label="Tipo de unidade"
            className="h-9 w-40"
            value={d.unitType}
            maxLength={40}
            placeholder="BM, Perfil…"
            onChange={(e) => set({ unitType: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2">
          Separador entre campos{" "}
          <Input
            aria-label="Separador entre campos"
            className="h-9 w-20 font-mono"
            value={d.separator}
            maxLength={5}
            onChange={(e) => set({ separator: e.target.value })}
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Na importação por texto, as unidades se separam por <b>uma linha em branco</b>: unidade um,
        linha em branco, unidade dois, linha em branco, e assim por diante. Os campos seguem o
        separador entre campos. Textos antigos que usam <code>###</code> entre unidades continuam
        sendo aceitos, sem alterar lotes e entregas já gravados.
      </p>
      {d.fields.map((f, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <span className="w-6 text-xs text-muted-foreground">{i + 1}.</span>
          <Input
            aria-label={`Nome do campo ${i + 1}`}
            className="h-9 w-56"
            value={f.label}
            maxLength={40}
            onChange={(e) => upd(i, { label: e.target.value })}
          />
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={f.required}
              onChange={(e) => upd(i, { required: e.target.checked })}
            />{" "}
            Obrigatório
          </label>
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={f.protected}
              onChange={(e) => upd(i, { protected: e.target.checked })}
            />{" "}
            Protegido (oculto até revelar)
          </label>
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={f.kind === "link"}
              onChange={(e) => upd(i, { kind: e.target.checked ? "link" : "text" })}
            />{" "}
            Link http(s)
          </label>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => move(i, -1)}
            disabled={i === 0}
          >
            ↑
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => move(i, 1)}
            disabled={i === d.fields.length - 1}
          >
            ↓
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive"
            onClick={() => set({ fields: d.fields.filter((_, j) => j !== i) })}
          >
            Remover
          </Button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() =>
          set({
            fields: [...d.fields, { label: "", protected: true, required: true, kind: "text" }],
          })
        }
      >
        Adicionar campo
      </Button>
      <div className="space-y-1">
        <Input
          aria-label="Linha de exemplo"
          className="font-mono"
          placeholder="Cole uma linha fictícia para conferir a separação"
          value={d.sample}
          onChange={(e) => set({ sample: e.target.value })}
        />
        {d.sample.trim() &&
          (preview ? (
            <ul className="text-xs">
              {preview.map((p) => (
                <li key={p.label}>
                  <b>{p.label}</b>: {p.secret ? "•••• (protegido)" : p.value}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-warning">
              Esta linha não bate com o formato (número de partes diferente); ela continuaria oculta
              com aviso.
            </p>
          ))}
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={d.confirmed}
          onChange={(e) => set({ confirmed: e.target.checked })}
        />{" "}
        Confirmo que este é o formato real das unidades deste produto
      </label>
      {d.fields.length > 0 && !d.confirmed && (
        <p className="text-xs text-muted-foreground">
          Formato sem confirmação: será salvo, mas não é usado em "Ver produto".
        </p>
      )}
    </div>
  );
}
