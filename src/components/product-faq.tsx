import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { ProductFaqItem } from "@/lib/product-faq-preview";

interface ProductFaqProps {
  items: ProductFaqItem[];
  /** Rótulo visível indicando que o conteúdo é demonstração. */
  demo?: boolean;
}

/** Lista expansível de perguntas frequentes de um produto. Escondida quando não há itens. */
export function ProductFaq({ items, demo = false }: ProductFaqProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  if (items.length === 0) return null;

  return (
    <section
      className="mt-6 rounded-2xl border border-border bg-surface p-6 sm:p-9"
      aria-labelledby="product-faq-title"
    >
      <div className="flex flex-wrap items-center gap-3">
        <p
          id="product-faq-title"
          className="text-xs font-semibold uppercase tracking-widest text-brand-light"
        >
          Perguntas frequentes
        </p>
        {demo && (
          <span className="rounded-full border border-warning/40 bg-warning/10 px-2.5 py-0.5 text-[11px] font-semibold text-warning">
            Conteúdo de demonstração
          </span>
        )}
      </div>
      <ul className="mt-5 divide-y divide-border rounded-xl border border-border">
        {items.map((item, index) => {
          const open = openIndex === index;
          return (
            <li key={item.question}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`product-faq-panel-${index}`}
                onClick={() => setOpenIndex(open ? null : index)}
                className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left text-sm font-semibold transition-colors hover:bg-background-secondary sm:px-5"
              >
                <span>{item.question}</span>
                <ChevronDown
                  className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
                />
              </button>
              {open && (
                <p
                  id={`product-faq-panel-${index}`}
                  className="px-4 pb-4 text-sm leading-6 text-muted-foreground sm:px-5"
                >
                  {item.answer}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
