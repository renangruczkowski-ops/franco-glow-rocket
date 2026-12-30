import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/** Only the customer-facing inputs used by the store; never units, orders, credentials or internal fields. */
export const getStorefrontCustomerView = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { admin } = await import("@/lib/admin-command.functions");
    const db = await admin(context, "customers:read", { silent: true });
    const [profile, banners, favorites, supplier] = await Promise.all([
      db
        .from("profiles")
        .select("username,display_name,account_status")
        .eq("user_id", data.userId)
        .single(),
      db
        .from("promotional_banners")
        .select(
          "id,eyebrow,title,description,cta_label,destination,starts_at,ends_at,active,sort_order",
        )
        .order("sort_order"),
      db.from("favorites").select("product_id").eq("user_id", data.userId),
      db.from("supplier_profiles").select("active").eq("user_id", data.userId).maybeSingle(),
    ]);
    if ([profile, banners, favorites, supplier].some((r) => r.error) || !profile.data)
      throw new Error("Não foi possível carregar a visualização do cliente.");
    return {
      profile: profile.data,
      banners: banners.data ?? [],
      favorites: favorites.data ?? [],
      supplier: supplier.data?.active === true,
    };
  });
