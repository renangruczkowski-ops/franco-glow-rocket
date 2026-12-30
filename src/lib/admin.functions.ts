import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";

type AdminRole =
  | "super_admin"
  | "admin"
  | "catalog_manager"
  | "order_manager"
  | "finance_manager"
  | "support_agent"
  | "content_manager"
  | "security_manager";

export type AdminOverview = {
  authorized: boolean;
  mfaRequired: boolean;
  roles: AdminRole[];
  permissions: string[];
  counts: {
    products: number;
    orders: number;
    customers: number;
    inventory: number;
    tickets: number;
  };
  integrations: Array<{
    id: string;
    name: string;
    provider: string;
    enabled: boolean;
    configured: boolean;
    mode: string;
  }>;
  paymentMethods: Array<{
    id: string;
    displayName: string;
    enabled: boolean;
    configured: boolean;
    mode: string;
  }>;
};

export const getAdminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminOverview> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roleRows, error: roleError } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (roleError) throw new Error("Não foi possível validar o acesso administrativo.");

    const roles = (roleRows ?? []).map((row) => row.role as AdminRole);
    const authorized = roles.length > 0;
    const aal = typeof context.claims.aal === "string" ? context.claims.aal : "aal1";
    if (!authorized)
      return {
        authorized: false,
        mfaRequired: false,
        roles: [],
        permissions: [],
        counts: { products: 0, orders: 0, customers: 0, inventory: 0, tickets: 0 },
        integrations: [],
        paymentMethods: [],
      };

    const { data: permissionRows, error: permissionError } = await supabaseAdmin
      .from("role_permissions")
      .select("permission")
      .in("role", roles);
    if (permissionError)
      throw new Error("Não foi possível carregar as permissões administrativas.");

    const superAdmin = roles.includes("super_admin");
    const permissions = superAdmin
      ? ["*"]
      : [...new Set((permissionRows ?? []).map((row) => row.permission))];
    if (ADMIN_MFA_REQUIRED && aal !== "aal2")
      return {
        authorized: true,
        mfaRequired: true,
        roles,
        permissions,
        counts: { products: 0, orders: 0, customers: 0, inventory: 0, tickets: 0 },
        integrations: [],
        paymentMethods: [],
      };

    const [products, orders, customers, inventory, tickets, integrations, paymentMethods] =
      await Promise.all([
        supabaseAdmin.from("products").select("id", { count: "exact", head: true }),
        supabaseAdmin.from("orders").select("id", { count: "exact", head: true }),
        supabaseAdmin.from("profiles").select("id", { count: "exact", head: true }),
        supabaseAdmin.from("inventory_items").select("id", { count: "exact", head: true }),
        supabaseAdmin.from("support_tickets").select("id", { count: "exact", head: true }),
        supabaseAdmin
          .from("api_integrations")
          .select("id,display_name,provider,status,environment")
          .order("display_name"),
        supabaseAdmin
          .from("payment_methods")
          .select("id,name,enabled,gateway_configured")
          .order("name"),
      ]);
    const failed = [
      products,
      orders,
      customers,
      inventory,
      tickets,
      integrations,
      paymentMethods,
    ].find((result) => result.error);
    if (failed?.error) throw new Error("Não foi possível carregar os dados administrativos.");

    return {
      authorized: true,
      mfaRequired: false,
      roles,
      permissions,
      counts: {
        products: products.count ?? 0,
        orders: orders.count ?? 0,
        customers: customers.count ?? 0,
        inventory: inventory.count ?? 0,
        tickets: tickets.count ?? 0,
      },
      integrations: (integrations.data ?? []).map((item) => ({
        id: item.id,
        name: item.display_name,
        provider: item.provider,
        enabled: item.status === "active",
        configured: item.status !== "not_configured",
        mode: item.environment,
      })),
      paymentMethods: (paymentMethods.data ?? []).map((item) => ({
        id: item.id,
        displayName: item.name,
        enabled: item.enabled,
        configured: item.gateway_configured,
        mode: "production",
      })),
    };
  });
