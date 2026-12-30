import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { toggleFavorite } from "@/lib/dashboard.functions";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { cn } from "@/lib/utils";
import { useViewAsUserId } from "@/lib/view-mode";
import { VIEW_READ_ONLY } from "@/lib/storefront-view-policy";
import { useStorefrontView } from "@/lib/use-storefront-view";

export function FavoriteButton({
  productId,
  className,
}: {
  productId: number;
  className?: string;
}) {
  const viewAs = useViewAsUserId();
  const view = useStorefrontView();
  const { user } = useAuth();
  const { data } = useCustomerPortal(Boolean(user) && !viewAs);
  const toggle = useServerFn(toggleFavorite);
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  // Estado local aplicado na hora do clique e revertido se o servidor recusar.
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const persisted =
    (viewAs ? view.data?.favorites : data?.favorites)?.some(
      (item) => item.product_id === productId,
    ) ?? false;
  const active = optimistic ?? persisted;

  async function handleClick() {
    if (viewAs) return;
    if (!user) {
      toast.info("Entre na sua conta para salvar favoritos.");
      return;
    }
    if (pending) return;
    const next = !active;
    setOptimistic(next);
    setPending(true);
    try {
      await toggle({ data: { productId, active: next } });
      await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
      setOptimistic(null);
      toast.success(next ? "Produto salvo nos favoritos." : "Produto removido dos favoritos.");
    } catch {
      setOptimistic(null);
      toast.error("Não foi possível atualizar seus favoritos.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={pending || Boolean(viewAs)}
      title={viewAs ? VIEW_READ_ONLY : undefined}
      aria-pressed={active}
      aria-label={active ? "Remover dos favoritos" : "Adicionar aos favoritos"}
      className={cn(active && "text-brand-light", className)}
      onClick={() => void handleClick()}
    >
      <Heart className={active ? "fill-current" : undefined} />
    </Button>
  );
}
