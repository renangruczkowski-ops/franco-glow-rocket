import { useEffect } from "react";
import { useCart } from "@/lib/cart-context";
import { useStorefront } from "@/lib/storefront";

/** Mantém o carrinho alinhado ao catálogo do servidor: preço/estoque atuais e remoção de itens inativos. */
export function CartSync() {
  const { data } = useStorefront();
  const { sync } = useCart();
  useEffect(() => {
    if (data) sync(data.products);
  }, [data, sync]);
  return null;
}
