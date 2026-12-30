import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type React from "react";
import { readViewAsUserId } from "./view-mode";
import { toast } from "sonner";
import { effectivePriceCents, type BmStockItem } from "@/lib/bm-stock";

/** Carrinho exclusivo de BMs com Gastos: cada ativo é único (sem quantidade). Preço é reconferido no servidor. */
export type BmCartLine = { id: string; slug: string; title: string; priceCents: number };

type Value = {
  lines: BmCartLine[];
  has: (id: string) => boolean;
  add: (item: BmStockItem) => boolean;
  remove: (id: string) => void;
  clear: () => void;
  totalCents: number;
};

// Identidade estável entre recarregamentos em tempo real (HMR).
const BM_CART_CONTEXT_KEY = "__francoBmCartContext";
const bmContextStore = globalThis as unknown as Record<
  string,
  React.Context<Value | null> | undefined
>;
const Ctx =
  bmContextStore[BM_CART_CONTEXT_KEY] ??
  (bmContextStore[BM_CART_CONTEXT_KEY] = createContext<Value | null>(null));
const KEY = "franco-bm-cart";

export function BmCartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<BmCartLine[]>([]);
  useEffect(() => {
    if (readViewAsUserId()) return;
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) setLines(JSON.parse(raw) as BmCartLine[]);
    } catch {
      window.localStorage.removeItem(KEY);
    }
  }, []);
  useEffect(() => {
    if (!readViewAsUserId()) window.localStorage.setItem(KEY, JSON.stringify(lines));
  }, [lines]);

  const value = useMemo<Value>(
    () => ({
      lines,
      has: (id) => lines.some((l) => l.id === id),
      add: (item) => {
        if (readViewAsUserId()) return false;
        const price = effectivePriceCents(item);
        if (item.status !== "published" || item.sale_mode !== "ready_delivery" || price === null) {
          toast.error("Este ativo não está disponível para compra.");
          return false;
        }
        if (lines.some((l) => l.id === item.id)) return true;
        setLines((cur) => [
          ...cur,
          { id: item.id, slug: item.slug, title: item.title, priceCents: price },
        ]);
        return true;
      },
      remove: (id) => {
        if (!readViewAsUserId()) setLines((cur) => cur.filter((l) => l.id !== id));
      },
      clear: () => {
        if (!readViewAsUserId()) setLines([]);
      },
      totalCents: lines.reduce((s, l) => s + l.priceCents, 0),
    }),
    [lines],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBmCart(): Value {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBmCart fora do BmCartProvider");
  return v;
}
