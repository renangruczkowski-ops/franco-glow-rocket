import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

/** Saúde operacional baseada em dados reais: integrações, webhooks, estoque e pedidos. */
export const getSystemHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "security:read");
    const since = new Date(Date.now() - 24 * 3600000).toISOString();

    const [integrations, failedLogs, failedWebhooks, lowStock, stuckOrders, settings] =
      await Promise.all([
        db
          .from("api_integrations")
          .select("provider,display_name,status,environment,last_error,last_checked_at")
          .order("display_name"),
        db
          .from("integration_logs")
          .select("id", { count: "exact", head: true })
          .neq("outcome", "success")
          .gte("created_at", since),
        db
          .from("payment_webhook_events")
          .select("id", { count: "exact", head: true })
          .eq("status", "failed"),
        db
          .from("inventory_items")
          .select("id", { count: "exact", head: true })
          .eq("status", "available"),
        db
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("status", "awaiting_delivery"),
        db
          .from("site_settings")
          .select("key,value,label,group_name")
          .eq("group_name", "sistema")
          .order("key"),
      ]);

    return {
      integrations: integrations.data ?? [],
      failedCalls24h: failedLogs.count ?? 0,
      failedWebhooks: failedWebhooks.count ?? 0,
      availableUnits: lowStock.count ?? 0,
      ordersAwaitingDelivery: stuckOrders.count ?? 0,
      systemSettings: settings.data ?? [],
    };
  });
