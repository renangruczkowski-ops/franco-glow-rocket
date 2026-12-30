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
  mapLegacyOrderDetail,
  mapLegacySupportMessage,
  mapLegacySupportTicket,
  mapLegacyWalletMovement,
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

/** Detalhes (cliente, itens, entrega) de um pedido histórico. Não inclui conteúdo entregue. */
export const getLegacyOrderDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ sourceKey: z.string().trim().min(1).max(200) }).parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { data: row, error } = await db
      .from("legacy_order_details")
      .select(
        "customer_name, items_text, delivery_recorded, delivered_at_original, status_original, payment_original",
      )
      .eq("source_key", data.sourceKey)
      .maybeSingle();
    if (error) throw new Error("Não foi possível carregar os detalhes do pedido histórico.");
    return row ? mapLegacyOrderDetail(row) : null;
  });

export const listLegacySupportTickets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        page,
        search,
        status: z
          .enum(["all", "Aberto", "Em análise", "Aguardando cliente", "Fechado"])
          .default("all"),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { from, to } = pageRange(data.page);
    let q = db
      .from("legacy_support_tickets")
      .select("*", { count: "exact" })
      .order("ticket_number", { ascending: false })
      .range(from, to);
    if (data.status !== "all") q = q.eq("status_original", data.status);
    const term = legacySearchTerm(data.search);
    if (term)
      q = q.or(
        `subject.ilike.%${term}%,customer_name.ilike.%${term}%,customer_email_normalized.ilike.%${term}%`,
      );
    const { data: rows, count, error } = await q;
    if (error) throw new Error("Não foi possível carregar os chamados históricos.");
    return {
      rows: ((rows ?? []) as Parameters<typeof mapLegacySupportTicket>[0][]).map(
        mapLegacySupportTicket,
      ),
      total: count ?? 0,
      pageSize: LEGACY_PAGE_SIZE,
    };
  });

/** Mensagens de um chamado histórico (conteúdo do cliente): a leitura fica registrada na auditoria. */
export const getLegacySupportTicketMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ ticketNumber: z.number().int().min(1).max(10_000_000) }).parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { data: rows, error } = await db
      .from("legacy_support_messages")
      .select("position, author_original, sent_at_original, body")
      .eq("ticket_source_key", `franco-original:ticket:${data.ticketNumber}`)
      .order("position", { ascending: true })
      .limit(500);
    if (error) throw new Error("Não foi possível carregar as mensagens do chamado histórico.");
    const { error: auditError } = await db.from("admin_audit_log").insert({
      actor_user_id: context.userId,
      action: "legacy_history.read_ticket",
      entity_type: "legacy_support_tickets",
      entity_id: String(data.ticketNumber),
      after_data: { messages: (rows ?? []).length },
    });
    if (auditError) throw new Error("Leitura cancelada: não foi possível registrar a auditoria.");
    return {
      messages: ((rows ?? []) as Parameters<typeof mapLegacySupportMessage>[0][]).map(
        mapLegacySupportMessage,
      ),
    };
  });

export const listLegacyWalletMovements = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ page, search }).parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { from, to } = pageRange(data.page);
    let q = db
      .from("legacy_wallet_movements")
      .select("*", { count: "exact" })
      .order("occurred_at", { ascending: false, nullsFirst: false })
      .order("movement_key")
      .range(from, to);
    const term = legacySearchTerm(data.search);
    if (term)
      q = q.or(
        `description.ilike.%${term}%,linked_order_number.ilike.%${term}%,entry_type.ilike.%${term}%`,
      );
    const { data: rows, count, error } = await q;
    if (error) throw new Error("Não foi possível carregar o histórico da carteira.");
    // Totais sobre todo o histórico (poucas linhas); valores só para conferência, não são saldo.
    const { data: all, error: totalError } = await db
      .from("legacy_wallet_movements")
      .select("real_cents, promo_cents")
      .limit(LEGACY_EXPORT_LIMIT);
    if (totalError)
      throw new Error("Não foi possível calcular os totais do histórico da carteira.");
    const sums = (
      (all ?? []) as { real_cents: number | string; promo_cents: number | string }[]
    ).reduce(
      (a, r) => ({ real: a.real + Number(r.real_cents), promo: a.promo + Number(r.promo_cents) }),
      { real: 0, promo: 0 },
    );
    return {
      rows: ((rows ?? []) as Parameters<typeof mapLegacyWalletMovement>[0][]).map(
        mapLegacyWalletMovement,
      ),
      total: count ?? 0,
      pageSize: LEGACY_PAGE_SIZE,
      sumRealCents: sums.real,
      sumPromoCents: sums.promo,
    };
  });
