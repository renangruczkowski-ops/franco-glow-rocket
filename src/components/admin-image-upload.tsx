import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { uploadProductImage } from "@/lib/admin-catalog.functions";

const TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX = 8;

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    r.readAsDataURL(file);
  });

/** Fotos do produto: enviar do computador (ou arrastar). A primeira é a capa. */
export function ImageUpload({
  value,
  onChange,
}: {
  value: string[];
  onChange: (urls: string[]) => void;
}) {
  const upload = useServerFn(uploadProductImage);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const send = async (files: FileList | File[]) => {
    const list = [...files].slice(0, MAX - value.length);
    if (!list.length) {
      toast.error(`Máximo de ${MAX} imagens.`);
      return;
    }
    setBusy(true);
    const urls = [...value];
    for (const f of list) {
      if (!TYPES.includes(f.type as (typeof TYPES)[number])) {
        toast.error(`${f.name}: use JPG, PNG ou WEBP.`);
        continue;
      }
      if (f.size > 4 * 1024 * 1024) {
        toast.error(`${f.name}: passa de 4 MB.`);
        continue;
      }
      try {
        const r = await upload({
          data: { contentType: f.type as (typeof TYPES)[number], base64: await toBase64(f) },
        });
        urls.push(r.url);
      } catch (e) {
        toast.error((e as Error).message);
      }
    }
    onChange(urls);
    setBusy(false);
  };

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((url, i) => (
            <li
              key={url}
              className="relative size-20 overflow-hidden rounded-md border border-border bg-muted"
            >
              <img src={url} alt={`Imagem ${i + 1}`} className="size-full object-cover" />
              {i === 0 && (
                <span className="absolute bottom-0 left-0 right-0 bg-primary/90 text-center text-[10px] font-medium text-primary-foreground">
                  Capa
                </span>
              )}
              <button
                type="button"
                aria-label={`Remover imagem ${i + 1}`}
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                className="absolute right-0.5 top-0.5 rounded-full bg-background/90 p-0.5 text-foreground hover:text-destructive"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length < MAX && (
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void send(e.dataTransfer.files);
          }}
          className={`flex w-full flex-col items-center gap-1 rounded-lg border-2 border-dashed p-5 text-sm transition-colors ${over ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"}`}
        >
          <ImagePlus className="size-5 text-muted-foreground" />
          <span className="font-medium">
            {busy ? "Enviando…" : "Clique para enviar ou arraste as imagens aqui"}
          </span>
          <span className="text-xs text-muted-foreground">
            JPG, PNG ou WEBP · máx 4 MB · {value.length}/{MAX}
          </span>
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept={TYPES.join(",")}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) void send(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
