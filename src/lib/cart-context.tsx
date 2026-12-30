import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type React from "react";
import { readViewAsUserId, useViewAsUserId } from "./view-mode";
import { toast } from "sonner";
import { trackEvent } from "@/lib/analytics";
import { isMadeToOrder } from "@/lib/quantity-discounts";
import type { Product } from "@/lib/catalog";
import {
  cartTotalReais,
  clampQuantity,
  MAX_CART_QUANTITY,
  reconcileCart,
  type CartLine,
} from "@/lib/cart-utils";

type CartValue = {
  cart: CartLine[];
  count: number;
  total: number;
  open: boolean;
  setOpen: (open: boolean) => void;
  add: (product: Product, quantity?: number) => void;
  remove: (id: number) => void;
  setQuantity: (id: number, quantity: number) => void;
  /** Reconcilia o carrinho com o catálogo público atual (preço do servidor prevalece). */
  sync: (products: Product[]) => void;
};

// Identidade estável do contexto: se este arquivo for recarregado em tempo real (HMR),
// provedor e consumidores continuam usando o mesmo objeto, evitando
// "useCart deve ser usado dentro do CartProvider".
const CART_CONTEXT_KEY = "__francoCartContext";
const contextStore = globalThis as unknown as Record<
  string,
  React.Context<CartValue | null> | undefined
>;
const CartContext =
  contextStore[CART_CONTEXT_KEY] ??
  (contextStore[CART_CONTEXT_KEY] = createContext<CartValue | null>(null));

export function CartProvider({ children }: { children: ReactNode }) {
  const viewAs = useViewAsUserId();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);

  const sync = useCallback((products: Product[]) => {
    if (readViewAsUserId()) return;
    const byId = new Map(products.map((product) => [product.id, product]));
    let removed = 0;
    setCart((lines) => {
      const next = reconcileCart(lines, byId);
      removed = lines.length - next.length;
      const changed = removed > 0 || next.some((line, index) => line !== lines[index]);
      return changed ? next : lines;
    });
    if (removed > 0)
      toast.info("Alguns itens do carrinho não estão mais disponíveis e foram removidos.");
  }, []);

  useEffect(() => {
    if (readViewAsUserId()) return;
    const raw = window.sessionStorage.getItem("franco-cart");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as CartLine[];
      // Carrinhos salvos antes do limite são ajustados (clamp), sem apagar dados.
      setCart(
        parsed.map((line) => ({
          ...line,
          quantity: clampQuantity(
            line.quantity,
            line.product?.stock,
            isMadeToOrder(line.product?.id ?? 0),
          ),
        })),
      );
    } catch {
      window.sessionStorage.removeItem("franco-cart");
    }
  }, []);

  useEffect(() => {
    if (readViewAsUserId()) return;
    window.sessionStorage.setItem("franco-cart", JSON.stringify(cart));
  }, [cart]);

  const value = useMemo<CartValue>(
    () => ({
      cart,
      count: cart.reduce((sum, line) => sum + line.quantity, 0),
      total: cartTotalReais(cart),
      open,
      setOpen,
      add: (product, quantity = 1) => {
        if (readViewAsUserId()) return;
        if (product.stock <= 0 && !isMadeToOrder(product.id)) {
          toast.error("Produto indisponível no momento.");
          return;
        }
        let clamped = false;
        setCart((lines) => {
          const found = lines.find((line) => line.product.id === product.id);
          if (!found)
            return [
              ...lines,
              {
                product,
                quantity: clampQuantity(quantity, product.stock, isMadeToOrder(product.id)),
              },
            ];
          const next = clampQuantity(
            found.quantity + quantity,
            product.stock,
            isMadeToOrder(product.id),
          );
          if (next < found.quantity + quantity) clamped = true;
          return lines.map((line) =>
            line.product.id === product.id ? { ...line, quantity: next } : line,
          );
        });
        if (clamped)
          toast.info(
            `Limite de ${MAX_CART_QUANTITY} unidades por produto (ou estoque disponível).`,
          );
        setOpen(true);
        trackEvent("add_to_cart", {
          entityType: "product",
          entityId: String(product.id),
          metadata: { quantity },
        });
      },
      remove: (id) => {
        if (readViewAsUserId()) return;
        trackEvent("remove_from_cart", { entityType: "product", entityId: String(id) });
        setCart((lines) => lines.filter((line) => line.product.id !== id));
      },
      setQuantity: (id, quantity) => {
        if (readViewAsUserId()) return;
        setCart((lines) =>
          lines.map((line) =>
            line.product.id === id
              ? {
                  ...line,
                  quantity: clampQuantity(quantity, line.product.stock, isMadeToOrder(id)),
                }
              : line,
          ),
        );
      },
      sync,
    }),
    [cart, open, sync],
  );

  return (
    <CartContext.Provider
      value={
        viewAs
          ? { ...value, cart: [], count: 0, total: 0, open: false, setOpen: () => undefined }
          : value
      }
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartValue {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart deve ser usado dentro do CartProvider");
  return context;
}
