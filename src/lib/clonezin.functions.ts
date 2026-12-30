import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";
import { readClonezinProduct } from "./clonezin.server";

export const getClonezinProduct = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (ADMIN_MFA_REQUIRED && context.claims["aal"] !== "aal2")
      throw new Error("Verificação em duas etapas obrigatória.");
    // Role and permission decisions use the authenticated client, before accessing supplier credentials.
    const { data: roles, error } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível validar o acesso administrativo.");
    const names = (roles ?? []).map((row) => row.role);
    if (!names.includes("super_admin")) {
      if (!names.length) throw new Error("Acesso restrito.");
      const { data: permissions, error: permissionError } = await context.supabase
        .from("role_permissions")
        .select("permission")
        .in("role", names);
      if (permissionError) throw new Error("Não foi possível validar o acesso administrativo.");
      if (!permissions?.some((row) => row.permission === "catalog:write"))
        throw new Error("Você não tem permissão para esta ação.");
    }
    return readClonezinProduct({
      gatewayKey: process.env["LOVABLE_API_KEY"] ?? "",
      connectionKey: process.env["UDC_CLONEZIN_API_KEY"] ?? "",
    });
  });
