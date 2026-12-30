import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { assertAccountNotBlocked } from "./account-verification";

/** Applies to authenticated app calls, never to payment/provider callbacks. */
export const enforceAccountAccess = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const header = getRequest().headers.get("authorization");
    if (!header) return next();
    if (!header.startsWith("Bearer ")) throw new Error("Não foi possível confirmar seu acesso.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const identity = await supabaseAdmin.auth.getUser(header.slice(7));
    if (identity.error || !identity.data.user)
      throw new Error("Não foi possível confirmar seu acesso.");
    const profile = await supabaseAdmin
      .from("profiles")
      .select("account_status")
      .eq("user_id", identity.data.user.id)
      .single();
    if (profile.error || !profile.data)
      throw new Error("Não foi possível confirmar a situação da conta.");
    assertAccountNotBlocked(profile.data.account_status);
    return next();
  },
);
