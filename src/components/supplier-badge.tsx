import { useQuery } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { useViewAsUserId } from "@/lib/view-mode";
import { useStorefrontView } from "@/lib/use-storefront-view";

/** Lê só o próprio status (regra do banco). Não concede nenhuma permissão. */
export function useSupplierStatus() {
  const viewAs = useViewAsUserId();
  const view = useStorefrontView();
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["my-supplier", user?.id],
    enabled: Boolean(user) && !viewAs,
    staleTime: 60_000,
    queryFn: async () => {
      if (!user) return false;
      const { data } = await supabase
        .from("supplier_profiles" as never)
        .select("active")
        .eq("user_id" as never, user.id as never)
        .maybeSingle();
      return Boolean((data as { active?: boolean } | null)?.active);
    },
  });
  return viewAs ? view.data?.supplier === true : data === true;
}

export function SupplierBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Fornecedor"
      className={`supplier-badge inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-success/60 bg-success/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-success ${className}`}
    >
      <BadgeCheck className="size-3" /> Fornecedor
    </span>
  );
}
