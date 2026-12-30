import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Minimize2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/delivery-fields";

/** Campo de uma unidade: valor público ou protegido (buscado só quando necessário). */
export type MField = { label: string; value: string | null; secret: boolean };
export type MUnit = {
  index: number;
  fields: MField[];
  structured: boolean;
  title?: string | undefined;
  tag?: string | undefined;
};
/** Busca o valor integral de um campo (ou "Conteúdo original") — no site real, o servidor confere o dono a cada chamada. */
export type Fetcher = (unit: number, label: string) => Promise<string>;

const LONG = 140;
const run = async (fn: () => Promise<void>) => {
  try {
    await fn();
  } catch (e) {
    toast.error((e as Error).message);
  }
};
const doCopy = async (text: string, msg: string) => {
  if (await copyText(text)) toast.success(msg);
  else toast.error("Não foi possível copiar.");
};

function MFieldRow({ unit, f, fetchValue }: { unit: number; f: MField; fetchValue: Fetcher }) {
  const [shown, setShown] = useState<string | null>(f.secret ? null : f.value);
  const [busy, setBusy] = useState<null | "reveal" | "copy">(null);
  const [open, setOpen] = useState(false);
  const get = async (k: "reveal" | "copy") => {
    if (!f.secret) return f.value ?? "";
    setBusy(k);
    try {
      return await fetchValue(unit, f.label);
    } finally {
      setBusy(null);
    }
  };
  const long = (shown?.length ?? 0) > LONG;
  const url = shown && /^https?:\/\/\S+$/i.test(shown.trim()) ? shown.trim() : null;
  return (
    <div className="mdl-field">
      <p className="mdl-label">{f.label}</p>
      <div
        className={`mdl-value ${long && !open ? "mdl-clamp" : ""} ${long && open ? "mdl-scroll" : ""}`}
      >
        {shown ?? "••••••••••"}
      </div>
      <div className="mdl-actions">
        {f.secret && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() =>
              run(async () => {
                if (shown) {
                  setShown(null);
                  setOpen(false);
                  return;
                }
                setShown(await get("reveal"));
              })
            }
          >
            {busy === "reveal" ? (
              <Loader2 className="animate-spin" />
            ) : shown ? (
              <EyeOff />
            ) : (
              <Eye />
            )}
            {shown ? "Ocultar" : "Revelar"}
          </Button>
        )}
        {long && (
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
            {open ? <ChevronUp /> : <ChevronDown />}
            {open ? "Recolher" : "Expandir"}
          </Button>
        )}
        {url && (
          <Button type="button" variant="outline" size="sm" asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              Abrir
            </a>
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          disabled={busy !== null}
          onClick={() =>
            run(async () => doCopy(shown ?? (await get("copy")), `${f.label} copiado.`))
          }
        >
          {busy === "copy" ? <Loader2 className="animate-spin" /> : <Copy />}Copiar
        </Button>
      </div>
    </div>
  );
}

function MUnitCard({ u, noun, fetchValue }: { u: MUnit; noun: string; fetchValue: Fetcher }) {
  const [open, setOpen] = useState(u.index === 0);
  const [busy, setBusy] = useState(false);
  const fields: MField[] = u.structured
    ? u.fields
    : [{ label: "Conteúdo original", value: null, secret: true }];
  return (
    <div className="mdl-card">
      <button
        type="button"
        className="mdl-card-head"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="mdl-num">{u.index + 1}</span>
        <span className="min-w-0 flex-1 text-left">
          <span className="block truncate font-semibold">
            {u.title ?? `${noun} ${u.index + 1}`}
          </span>
          {u.tag && (
            <span className="block truncate text-xs font-medium text-primary">{u.tag}</span>
          )}
        </span>
        {open ? (
          <ChevronUp className="size-5 shrink-0" />
        ) : (
          <ChevronDown className="size-5 shrink-0" />
        )}
      </button>
      {open && (
        <div className="mdl-card-body">
          {!u.structured && (
            <p className="text-xs text-muted-foreground">
              Os campos desta unidade não foram identificados pelo formato do produto. O conteúdo
              original está preservado e protegido.
            </p>
          )}
          {fields.map((f) => (
            <MFieldRow key={f.label} unit={u.index} f={f} fetchValue={fetchValue} />
          ))}
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={() =>
              run(async () => {
                setBusy(true);
                try {
                  await doCopy(await fetchValue(u.index, "Conteúdo original"), "Unidade copiada.");
                } finally {
                  setBusy(false);
                }
              })
            }
          >
            {busy ? <Loader2 className="animate-spin" /> : <Copy />}Copiar esta unidade
          </Button>
        </div>
      )}
    </div>
  );
}

/** Entrega exclusiva para telas pequenas. O computador continua usando a tabela original. */
export function MobileDelivery({
  units,
  total,
  filtered,
  fileBase,
  noun,
  fetchValue,
}: {
  units: MUnit[];
  total: number;
  filtered: boolean;
  fileBase: string;
  noun: string;
  fetchValue: Fetcher;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "reveal" | "copy" | "download">(null);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const fetchAll = async () => {
    const p: string[] = [];
    for (const u of units) p.push(await fetchValue(u.index, "Conteúdo original"));
    return p.join("\n\n");
  };
  const act = (k: "reveal" | "copy" | "download", fn: () => Promise<void>) =>
    run(async () => {
      setBusy(k);
      try {
        await fn();
      } finally {
        setBusy(null);
      }
    });
  const suffix = filtered ? ` (${units.length} de ${total})` : "";
  return (
    <div className="space-y-4">
      <section className="mdl-box">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">Todas as contas</h2>
          <span className="shrink-0 text-sm text-muted-foreground">
            {units.length} {units.length === 1 ? "unidade" : "unidades"}
            {filtered ? ` de ${total}` : ""}
          </span>
        </div>
        <div className="mdl-btns">
          {shown === null ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null || !units.length}
              onClick={() => act("reveal", async () => setShown(await fetchAll()))}
            >
              {busy === "reveal" ? <Loader2 className="animate-spin" /> : <Eye />}Revelar tudo
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => setShown(null)}>
                <EyeOff />
                Ocultar tudo
              </Button>
              <Button type="button" variant="outline" onClick={() => setShown(null)}>
                <Minimize2 />
                Minimizar
              </Button>
            </>
          )}
          <Button
            type="button"
            disabled={busy !== null || !units.length}
            onClick={() =>
              act("copy", async () =>
                doCopy(shown ?? (await fetchAll()), `Todos os dados copiados${suffix}.`),
              )
            }
          >
            {busy === "copy" ? <Loader2 className="animate-spin" /> : <Copy />}Copiar tudo
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null || !units.length}
            onClick={() =>
              act("download", async () => {
                const text = shown ?? (await fetchAll());
                const url = URL.createObjectURL(
                  new Blob([text], { type: "text/plain;charset=utf-8" }),
                );
                const a = document.createElement("a");
                a.href = url;
                a.download = `${fileBase}${filtered ? "-filtrado" : ""}.txt`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 30_000);
                toast.success(`Arquivo baixado${suffix}.`);
              })
            }
          >
            {busy === "download" ? <Loader2 className="animate-spin" /> : <Download />}Baixar dados
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Copiar tudo e Baixar dados incluem os dados completos
          {filtered ? " das unidades da pesquisa" : ""}, mesmo com o bloco oculto.
        </p>
        {shown !== null && <pre className="mdl-all">{shown}</pre>}
      </section>

      <section className="space-y-3">
        <Button
          type="button"
          variant={fieldsOpen ? "outline" : "default"}
          className="w-full justify-between"
          size="lg"
          aria-expanded={fieldsOpen}
          onClick={() => setFieldsOpen((o) => !o)}
        >
          <span>Dados separados por campo</span>
          {fieldsOpen ? <ChevronUp /> : <ChevronDown />}
        </Button>
        {fieldsOpen &&
          units.map((u) => <MUnitCard key={u.index} u={u} noun={noun} fetchValue={fetchValue} />)}
      </section>
    </div>
  );
}
