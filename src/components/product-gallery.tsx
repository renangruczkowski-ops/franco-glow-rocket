import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";
import { iconFor } from "@/lib/catalog";

/** Fotos do produto sem corte (object-contain); toque amplia em tela cheia; navegação quando houver mais de uma. */
export function ProductGallery({
  images,
  name,
  category,
}: {
  images: string[];
  name: string;
  category: string;
}) {
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const Icon = iconFor(category);
  const current = images[Math.min(index, images.length - 1)];
  const go = (step: number) => setIndex((value) => (value + step + images.length) % images.length);

  // Fecha a ampliação com a tecla Esc e trava a rolagem da página enquanto aberta.
  useEffect(() => {
    if (!zoomed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setZoomed(false);
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [zoomed]);

  const navButtons = (extraClass: string) => (
    <>
      <button
        type="button"
        aria-label="Foto anterior"
        onClick={(event) => {
          event.stopPropagation();
          go(-1);
        }}
        className={`absolute left-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background/80 text-foreground backdrop-blur hover:bg-background ${extraClass}`}
      >
        <ChevronLeft className="size-5" />
      </button>
      <button
        type="button"
        aria-label="Próxima foto"
        onClick={(event) => {
          event.stopPropagation();
          go(1);
        }}
        className={`absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background/80 text-foreground backdrop-blur hover:bg-background ${extraClass}`}
      >
        <ChevronRight className="size-5" />
      </button>
      <span className="absolute bottom-2 right-2 rounded-full bg-background/80 px-2.5 py-1 text-xs font-semibold">
        {index + 1}/{images.length}
      </span>
    </>
  );

  return (
    <div className="space-y-3">
      <div className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-border bg-background-secondary">
        {current ? (
          <button
            type="button"
            aria-label={`Ampliar foto ${index + 1} de ${images.length} de ${name}`}
            onClick={() => setZoomed(true)}
            className="group relative block w-full cursor-zoom-in"
          >
            <img
              src={current}
              alt={`${name} — foto ${index + 1} de ${images.length}`}
              className="block h-auto w-full"
              loading="eager"
            />
            <span className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-background/80 px-2.5 py-1 text-xs font-semibold text-foreground opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <ZoomIn className="size-3.5" /> Tocar para ampliar
            </span>
          </button>
        ) : (
          <div
            className="flex min-h-48 flex-col items-center justify-center gap-3 py-10 text-muted-foreground"
            aria-label="Produto sem foto cadastrada"
          >
            <span className="flex size-20 items-center justify-center rounded-2xl bg-primary/10 text-brand-light">
              <Icon className="size-10" />
            </span>
            <span className="font-display text-sm font-semibold">Franco Contingência</span>
          </div>
        )}
        {images.length > 1 && navButtons("")}
      </div>
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              aria-label={`Ver foto ${i + 1}`}
              aria-current={i === index}
              onClick={() => setIndex(i)}
              className={`size-16 shrink-0 overflow-hidden rounded-lg border bg-background-secondary ${i === index ? "border-primary" : "border-border opacity-70 hover:opacity-100"}`}
            >
              <img src={src} alt="" className="h-full w-full object-contain" loading="lazy" />
            </button>
          ))}
        </div>
      )}

      {zoomed && current && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Foto ampliada de ${name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4 backdrop-blur-sm"
          onClick={() => setZoomed(false)}
        >
          <button
            type="button"
            aria-label="Fechar foto ampliada"
            onClick={() => setZoomed(false)}
            className="absolute right-4 top-4 flex size-11 items-center justify-center rounded-full border border-border bg-background/80 text-foreground backdrop-blur hover:bg-background"
          >
            <X className="size-5" />
          </button>
          <img
            src={current}
            alt={`${name} — foto ${index + 1} de ${images.length} ampliada`}
            className="max-h-full max-w-full object-contain"
            onClick={(event) => event.stopPropagation()}
          />
          {images.length > 1 && navButtons("z-10")}
        </div>
      )}
    </div>
  );
}
