import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  LEGACY_EXPORT_LIMIT,
  LEGACY_PAGE_SIZE,
  legacyCustomersCsv,
  legacyOrdersCsv,
  legacySearchTerm,
  mapLegacyCustomer,
  mapLegacyOrder,
  pageRange,
} from "@/lib/legacy-history";

/**
 * Histórico recuperado — leitura exclusiva do Super Admin, sempre pelo servidor
 * (as tabelas legacy_* não têm acesso para anon/authenticated). Nada aqui grava
 * em tabelas operacionais; a exportação gera registro de auditoria.
 */
async function superAdmin(context: { userId: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (error) throw new Error("Não foi possível validar o acesso administrativo.");
  if (!data) throw new Error("Somente Super Admin.");
  return supabaseAdmin as any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const page = z.number().int().min(1).max(10000).default(1);
const search = z.string().trim().max(120).default("");

export const getLegacyHistorySummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await superAdmin(context);
    const { data, error } = await db.rpc("legacy_history_summary_service");
    if (error) throw new Error("Não foi possível carregar o resumo do histórico recuperado.");
    return data as {
      customers: {
        total: number;
        by_status: Record<string, number>;
        total_displayed_cents: number;
      };
      orders: {
        total: number;
        by_status: Record<string, number>;
        by_environment: Record<string, number>;
        total_cents: number;
      };
    };
  });

export const listLegacyCustomers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        page,
        search,
        status: z.enum(["all", "active", "blocked", "pending", "unknown"]).default("all"),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { from, to } = pageRange(data.page);
    let q = db
      .from("legacy_customers")
      .select("*", { count: "exact" })
      .order("source_position", { ascending: true, nullsFirst: false })
      .order("source_key")
      .range(from, to);
    if (data.status !== "all") q = q.eq("status", data.status);
    const term = legacySearchTerm(data.search);
    if (term) q = q.or(`display_name.ilike.%${term}%,email_normalized.ilike.%${term}%`);
    const { data: rows, count, error } = await q;
    if (error) throw new Error("Não foi possível carregar os clientes históricos.");
    return {
      rows: ((rows ?? []) as Parameters<typeof mapLegacyCustomer>[0][]).map(mapLegacyCustomer),
      total: count ?? 0,
      pageSize: LEGACY_PAGE_SIZE,
    };
  });

export const listLegacyOrders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        page,
        search,
        status: z
          .string()
          .trim()
          .max(80)
          .regex(/^[a-z_]*$/)
          .default(""),
        environment: z.enum(["all", "production", "sandbox", "unknown"]).default("all"),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { from, to } = pageRange(data.page);
    let q = db
      .from("legacy_orders")
      .select("*", { count: "exact" })
      .order("ordered_at", { ascending: false, nullsFirst: false })
      .order("source_key")
      .range(from, to);
    if (data.status) q = q.eq("status_original", data.status);
    if (data.environment !== "all") q = q.eq("environment", data.environment);
    const term = legacySearchTerm(data.search);
    if (term) q = q.or(`order_number.ilike.%${term}%,customer_email_normalized.ilike.%${term}%`);
    const { data: rows, count, error } = await q;
    if (error) throw new Error("Não foi possível carregar os pedidos históricos.");
    return {
      rows: ((rows ?? []) as Parameters<typeof mapLegacyOrder>[0][]).map(mapLegacyOrder),
      total: count ?? 0,
      pageSize: LEGACY_PAGE_SIZE,
    };
  });

export const exportLegacyHistoryCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ kind: z.enum(["customers", "orders"]) }).parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const table = data.kind === "customers" ? "legacy_customers" : "legacy_orders";
    const order = data.kind === "customers" ? "source_position" : "ordered_at";
    const { data: rows, error } = await db
      .from(table)
      .select("*")
      .order(order, { ascending: data.kind === "customers", nullsFirst: false })
      .order("source_key")
      .limit(LEGACY_EXPORT_LIMIT);
    if (error) throw new Error("Não foi possível exportar o histórico recuperado.");
    const list = (rows ?? []) as Parameters<typeof mapLegacyCustomer>[0][] &
      Parameters<typeof mapLegacyOrder>[0][];
    const csv =
      data.kind === "customers"
        ? legacyCustomersCsv(list.map(mapLegacyCustomer))
        : legacyOrdersCsv(list.map(mapLegacyOrder));
    const { error: auditError } = await db.from("admin_audit_log").insert({
      actor_user_id: context.userId,
      action: "legacy_history.export",
      entity_type: `legacy_${data.kind}`,
      entity_id: "all",
      after_data: { rows: list.length },
    });
    if (auditError)
      throw new Error("Exportação cancelada: não foi possível registrar a auditoria.");
    return { csv, rows: list.length };
  });
