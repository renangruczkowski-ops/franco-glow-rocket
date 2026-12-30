import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { summarizeRevenue, type RevenueOrder } from "@/lib/finance-metrics";
import { requestIp } from "@/lib/request-ip";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";
import { safeIlikeTerm } from "@/lib/pg-search";

type Ctx = { userId: string; claims: Record<string, unknown> };

/** Autorização administrativa reaproveitada pelos módulos de comando do Admin. */
export async function admin(context: Ctx, permission: string, opts: { silent?: boolean } = {}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const aal =
    typeof context.claims["aal"] === "string" ? (context.claims["aal"] as string) : "aal1";
  if (ADMIN_MFA_REQUIRED && aal !== "aal2")
    throw new Error("Verificação em duas etapas obrigatória para esta ação.");
  const denyLog = async (reason: string) =>
    opts.silent
      ? undefined
      : supabaseAdmin.from("security_events").insert({
          user_id: context.userId,
          kind: "admin.denied",
          severity: "warning",
          ip: await requestIp(),
          description: `Ação administrativa recusada (${permission})`,
          metadata: { outcome: "refused", reason, permission },
        } as never);
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  if (error) throw new Error("Não foi possível validar o acesso administrativo.");
  const roles = (roleRows ?? []).map((r) => r.role);
  if (roles.length === 0) {
    await denyLog("no_admin_role");
    throw new Error("Acesso restrito.");
  }
  if (!roles.includes("super_admin")) {
    const { data: perms, error: permsError } = await supabaseAdmin
      .from("role_permissions")
      .select("permission")
      .in("role", roles);
    // Falha ao ler permissões é erro de validação, nunca negação silenciosa de um admin legítimo.
    if (permsError) throw new Error("Não foi possível validar o acesso administrativo.");
    const allowed = new Set((perms ?? []).map((p) => p.permission));
    if (!allowed.has(permission)) {
      await denyLog("missing_permission");
      throw new Error("Você não tem permissão para esta ação.");
    }
  }
  return supabaseAdmin;
}

const dayKey = (value: string) => new Date(value).toISOString().slice(0, 10);

export type AdminDashboard = {
  rangeDays: number;
  from: string;
  totals: {
    orders: number;
    paidOrders: number;
    revenueCents: number;
    customers: number;
    tickets: number;
  };
  previous: {
    orders: number;
    paidOrders: number;
    revenueCents: number;
    customers: number;
    tickets: number;
  };
  series: Array<{ date: string; orders: number; revenueCents: number; customers: number }>;
  alerts: Array<{
    id: string;
    label: string;
    count: number;
    to: string;
    tab?: string;
    tone: "warning" | "info";
  }>;
};

export const getAdminDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30) })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }): Promise<AdminDashboard> => {
    const db = await admin(context, "dashboard:read");
    const days = data.days;
    const now = Date.now();
    const from = new Date(now - days * 86400000);
    const previousFrom = new Date(now - days * 2 * 86400000);

    const [
      orders,
      profiles,
      tickets,
      paidWithoutDelivery,
      openTickets,
      pendingSuppliers,
      brokenIntegrations,
      lowStock,
      refunds,
    ] = await Promise.all([
      db
        .from("orders")
        .select(
          "id,user_id,created_at,payment_status,status,total_cents,environment,benefit_snapshot",
        )
        .gte("created_at", previousFrom.toISOString()),
      db
        .from("profiles")
        .select("user_id,created_at")
        .gte("created_at", previousFrom.toISOString()),
      db
        .from("support_tickets")
        .select("user_id,created_at")
        .gte("created_at", previousFrom.toISOString()),
      db
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("payment_status", "confirmed")
        .in("status", ["pending", "processing", "awaiting_delivery"]),
      db
        .from("support_tickets")
        .select("id", { count: "exact", head: true })
        .in("status", ["open", "pending", "waiting_customer"]),
      db
        .from("supplier_applications")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      db
        .from("api_integrations")
        .select("id", { count: "exact", head: true })
        .not("last_error", "is", null),
      db
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("active", true)
        .lte("stock", 3),
      db
        .from("wallet_ledger")
        .select("reference_id,real_amount_cents")
        .eq("entry_type", "refund")
        .eq("environment", "production")
        .limit(10000),
    ]);
    if (orders.error || profiles.error || tickets.error || refunds.error)
      throw new Error("Não foi possível carregar os indicadores.");

    // Só dados reais: sem sandbox, sem contas da equipe/teste e sem produtos de teste.
    const { annotateTestOrders, testAccountIds } = await import("@/lib/real-data.server");
    const testIds = await testAccountIds(db);
    const realOrders = (await annotateTestOrders(db, orders.data ?? [], testIds)).filter(
      (row) =>
        (row.environment ?? "production") !== "sandbox" &&
        !(row as { test_reason?: string | null }).test_reason,
    );
    const realProfiles = (profiles.data ?? []).filter((row) => !testIds.has(row.user_id));
    const realTickets = (tickets.data ?? []).filter(
      (row) => !row.user_id || !testIds.has(row.user_id),
    );
    const inCurrent = (value: string) => new Date(value) >= from;

    const sum = (rows: RevenueOrder[], current: boolean) => {
      const scoped = rows.filter((row) => inCurrent(row.created_at) === current);
      const rev = summarizeRevenue(scoped, refunds.data ?? []);
      return { count: scoped.length, paid: rev.paidOrders, revenue: rev.revenueCents };
    };

    const currentOrders = sum(realOrders, true);
    const previousOrders = sum(realOrders, false);
    const currentCustomers = realProfiles.filter((row) => inCurrent(row.created_at)).length;
    const previousCustomers = realProfiles.length - currentCustomers;
    const currentTickets = realTickets.filter((row) => inCurrent(row.created_at)).length;
    const previousTickets = realTickets.length - currentTickets;

    const series: AdminDashboard["series"] = [];
    for (let index = days - 1; index >= 0; index -= 1) {
      const date = new Date(now - index * 86400000).toISOString().slice(0, 10);
      const dayOrders = realOrders.filter((row) => dayKey(row.created_at) === date);
      series.push({
        date,
        orders: dayOrders.length,
        revenueCents: summarizeRevenue(dayOrders, refunds.data ?? []).revenueCents,
        customers: realProfiles.filter((row) => dayKey(row.created_at) === date).length,
      });
    }

    const alerts: AdminDashboard["alerts"] = [
      {
        id: "delivery",
        label: "Pedidos pagos aguardando entrega",
        count: paidWithoutDelivery.count ?? 0,
        to: "/admin/pedidos",
        tone: "warning",
      },
      {
        id: "tickets",
        label: "Chamados de suporte abertos",
        count: openTickets.count ?? 0,
        to: "/admin/clientes",
        tab: "tickets",
        tone: "info",
      },
      {
        id: "suppliers",
        label: "Candidaturas de fornecedor pendentes",
        count: pendingSuppliers.count ?? 0,
        to: "/admin/parcerias",
        tab: "fornecedores",
        tone: "info",
      },
      {
        id: "integrations",
        label: "Integrações com erro registrado",
        count: brokenIntegrations.count ?? 0,
        to: "/admin/configuracoes",
        tab: "apis",
        tone: "warning",
      },
      {
        id: "stock",
        label: "Produtos ativos com estoque baixo",
        count: lowStock.count ?? 0,
        to: "/admin/estoque",
        tone: "warning",
      },
    ];

    return {
      rangeDays: days,
      from: from.toISOString(),
      totals: {
        orders: currentOrders.count,
        paidOrders: currentOrders.paid,
        revenueCents: currentOrders.revenue,
        customers: currentCustomers,
        tickets: currentTickets,
      },
      previous: {
        orders: previousOrders.count,
        paidOrders: previousOrders.paid,
        revenueCents: previousOrders.revenue,
        customers: previousCustomers,
        tickets: previousTickets,
      },
      series,
      alerts,
    };
  });

export type AdminSearchResult = {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  to: string;
  tab?: string;
};

export const searchAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ term: z.string().trim().min(2).max(80) }).parse(d))
  .handler(async ({ context, data }): Promise<AdminSearchResult[]> => {
    const db = await admin(context, "dashboard:read");
    const term = safeIlikeTerm(data.term);
    if (!term) return [];
    const numeric = Number(term.replace(/\D/g, ""));
    const hasNumber = Number.isFinite(numeric) && term.replace(/\D/g, "").length > 0;

    const [products, customers, orders, tickets, suppliers] = await Promise.all([
      db.from("products").select("id,name,category,active").ilike("name", `%${term}%`).limit(6),
      db
        .from("profiles")
        .select("id,username,email,account_status")
        .or(`username.ilike.%${term}%,email.ilike.%${term}%`)
        .limit(6),
      hasNumber
        ? db
            .from("orders")
            .select("id,order_number,status,payment_status")
            .eq("order_number", numeric)
            .limit(5)
        : Promise.resolve({ data: [], error: null } as never),
      db
        .from("support_tickets")
        .select("id,ticket_number,subject,status")
        .ilike("subject", `%${term}%`)
        .limit(5),
      db
        .from("supplier_applications")
        .select("id,legal_name,cnpj,status")
        .or(`legal_name.ilike.%${term}%,cnpj.ilike.%${term}%`)
        .limit(5),
    ]);

    const results: AdminSearchResult[] = [];
    for (const row of products.data ?? [])
      results.push({
        id: `p-${row.id}`,
        group: "Produtos",
        title: row.name,
        subtitle: `${row.category} · ${row.active ? "Ativo" : "Oculto"}`,
        to: "/admin/produtos",
      });
    for (const row of customers.data ?? [])
      results.push({
        id: `c-${row.id}`,
        group: "Clientes",
        title: row.username ?? row.email ?? "Cliente",
        subtitle: `${row.email ?? ""} · ${row.account_status ?? "active"}`,
        to: "/admin/clientes",
      });
    for (const row of orders.data ?? [])
      results.push({
        id: `o-${row.id}`,
        group: "Pedidos",
        title: `Pedido #${row.order_number}`,
        subtitle: `${row.status} · ${row.payment_status}`,
        to: "/admin/pedidos",
      });
    for (const row of tickets.data ?? [])
      results.push({
        id: `t-${row.id}`,
        group: "Chamados",
        title: `#${row.ticket_number} ${row.subject}`,
        subtitle: row.status,
        to: "/admin/clientes",
        tab: "tickets",
      });
    for (const row of suppliers.data ?? [])
      results.push({
        id: `s-${row.id}`,
        group: "Fornecedores",
        title: row.legal_name,
        subtitle: `${row.cnpj} · ${row.status}`,
        to: "/admin/parcerias",
        tab: "fornecedores",
      });
    return results;
  });

export type AdminNotification = {
  id: string;
  title: string;
  detail: string;
  to: string;
  tab?: string;
  tone: "warning" | "info";
};

export const getAdminNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminNotification[]> => {
    const db = await admin(context, "dashboard:read");
    const [paidWithoutDelivery, openTickets, pendingSuppliers, brokenIntegrations, lowStock] =
      await Promise.all([
        db
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("payment_status", "confirmed")
          .in("status", ["pending", "processing", "awaiting_delivery"]),
        db
          .from("support_tickets")
          .select("id", { count: "exact", head: true })
          .in("status", ["open", "pending", "waiting_customer"]),
        db
          .from("supplier_applications")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
        db.from("api_integrations").select("display_name").not("last_error", "is", null).limit(5),
        db
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("active", true)
          .lte("stock", 3),
      ]);

    const list: AdminNotification[] = [];
    if ((paidWithoutDelivery.count ?? 0) > 0)
      list.push({
        id: "delivery",
        title: "Pedidos pagos sem entrega",
        detail: `${paidWithoutDelivery.count} pedido(s) aguardando entrega.`,
        to: "/admin/pedidos",
        tone: "warning",
      });
    if ((openTickets.count ?? 0) > 0)
      list.push({
        id: "tickets",
        title: "Chamados abertos",
        detail: `${openTickets.count} chamado(s) aguardando resposta.`,
        to: "/admin/clientes",
        tab: "tickets",
        tone: "info",
      });
    if ((pendingSuppliers.count ?? 0) > 0)
      list.push({
        id: "suppliers",
        title: "Fornecedores pendentes",
        detail: `${pendingSuppliers.count} candidatura(s) para revisar.`,
        to: "/admin/parcerias",
        tab: "fornecedores",
        tone: "info",
      });
    if ((lowStock.count ?? 0) > 0)
      list.push({
        id: "stock",
        title: "Estoque baixo",
        detail: `${lowStock.count} produto(s) ativos com 3 unidades ou menos.`,
        to: "/admin/estoque",
        tone: "warning",
      });
    for (const row of brokenIntegrations.data ?? [])
      list.push({
        id: `api-${row.display_name}`,
        title: `Integração com erro: ${row.display_name}`,
        detail: "Verifique a configuração da integração.",
        to: "/admin/configuracoes",
        tab: "apis",
        tone: "warning",
      });
    return list;
  });
