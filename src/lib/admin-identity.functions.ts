import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type AdminIdentity = {
  isAdmin: boolean;
  isSuperAdmin: boolean;
  canManageRoles: boolean;
  label: string | null;
};

/** Returns only friendly role information for the authenticated user. No ids, tokens or permissions. */
export const getAdminIdentity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminIdentity> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    // Falha de consulta é erro (tela mostra falha e tenta de novo), nunca "não é admin".
    if (error) throw new Error("Não foi possível validar o acesso administrativo.");
    const roles = (data ?? []).map((row) => row.role);
    const isSuperAdmin = roles.includes("super_admin");
    const isAdmin = roles.length > 0;
    // Gestão de papéis é exclusiva do super_admin (permissão admin_roles:write).
    const canManageRoles = isSuperAdmin;
    return {
      isAdmin,
      isSuperAdmin,
      canManageRoles,
      label: isSuperAdmin ? "Super Admin" : isAdmin ? "Administrador" : null,
    };
  });
