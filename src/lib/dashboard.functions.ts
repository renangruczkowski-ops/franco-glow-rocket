import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { digitsOnly, isValidCnpj, isValidCpf } from "@/lib/br-documents";
import { customerProductName } from "@/lib/product-display";
import { sumCustomerPoints } from "@/lib/points-balance";
import {
  checkoutItemsSchema,
  isMadeToOrder,
  isWhatsappOrder,
  quantityUnitPriceCents,
} from "@/lib/quantity-discounts";

const validOrderStatuses = ["paid", "processing", "awaiting_delivery", "delivered", "completed"];

export const getCustomerPortal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => buildCustomerPortal(context.supabase, context.userId));

/**
 * Modo visualização (Admin): o mesmo painel do cliente, montado só com leituras e filtrado pelo ID
 * do cliente. Nada aqui grava dados do cliente; cada abertura fica no histórico do Admin.
 */
export const getCustomerPortalView = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { admin } = await import("@/lib/admin-command.functions");
    const db = await admin(context, "customers:read");
    await db.from("admin_audit_log").insert({
      actor_user_id: context.userId,
      action: "customer.view_as",
      entity_type: "profile",
      entity_id: data.userId,
      before_data: null as never,
      after_data: null as never,
      reason: "Modo visualização (somente leitura)",
    });
    return buildCustomerPortal(db, data.userId);
  });

// Toda tabela do cliente é filtrada pelo ID dele: vale igual para o cliente (RLS) e para o Admin (sem RLS).
async function buildCustomerPortal(db: SupabaseClient<Database>, userId: string) {
  const [
    profileResult,
    ordersResult,
    itemsResult,
    walletResult,
    tiersResult,
    benefitsResult,
    milestonesResult,
    paymentsResult,
    campaignsResult,
    favoritesResult,
    ticketsResult,
    activitiesResult,
    couponsResult,
    menuResult,
    bannersResult,
    supplierResult,
    pointsResult,
    notificationsResult,
    preferencesResult,
    faqResult,
    referralsResult,
    settingsResult,
    ticketMessagesResult,
  ] = await Promise.all([
    db.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
    db.from("orders").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    db.from("order_items").select("*, orders!inner(user_id)").eq("orders.user_id", userId),
    db
      .from("wallet_ledger")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    db.from("benefit_tiers").select("*").order("threshold_cents"),
    db.from("tier_benefits").select("*").order("sort_order"),
    db.from("benefit_milestones").select("*").order("threshold_cents"),
    db.from("payment_methods").select("*").order("sort_order"),
    db.from("wallet_bonus_campaigns").select("*").order("created_at", { ascending: false }),
    db.from("favorites").select("*").eq("user_id", userId),
    db
      .from("support_tickets")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    db
      .from("security_activities")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("coupons")
      .select("*")
      .eq("active", true)
      .or(`restricted_user_id.is.null,restricted_user_id.eq.${userId}`),
    db.from("customer_menu_items").select("*").order("sort_order"),
    db.from("promotional_banners").select("*").order("sort_order"),
    db.from("supplier_applications").select("*").eq("user_id", userId).maybeSingle(),
    db
      .from("loyalty_points_ledger")
      .select("*")
      .eq("user_id", userId)
      .eq("environment", "production")
      .order("created_at", { ascending: false })
      .limit(200),
    db
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    db.from("customer_preferences").select("*").eq("user_id", userId).maybeSingle(),
    db.from("faq_entries").select("*").eq("active", true).order("sort_order"),
    db
      .from("referrals")
      .select("*")
      .or(`referrer_user_id.eq.${userId},referred_user_id.eq.${userId}`)
      .order("created_at", { ascending: false }),
    db.from("site_settings").select("key,value").eq("is_public", true),
    db
      .from("support_messages")
      .select("*, support_tickets!inner(user_id)")
      .eq("support_tickets.user_id", userId)
      .order("created_at"),
  ]);

  const failed = [
    profileResult,
    ordersResult,
    itemsResult,
    walletResult,
    tiersResult,
    benefitsResult,
    milestonesResult,
    paymentsResult,
    campaignsResult,
    favoritesResult,
    ticketsResult,
    activitiesResult,
    couponsResult,
    menuResult,
    bannersResult,
    supplierResult,
    pointsResult,
    notificationsResult,
    preferencesResult,
    faqResult,
    referralsResult,
    settingsResult,
    ticketMessagesResult,
  ].find((result) => result.error);
  if (failed?.error) throw new Error(failed.error.message);

  const { readOrderDeliveries } = await import("@/lib/order-delivery.server");
  const orders = await Promise.all(
    (ordersResult.data ?? []).map(async (order) => {
      if (!["delivered", "completed"].includes(order.status)) return order;
      const delivery = await readOrderDeliveries(order.id, userId);
      return delivery.items.length && delivery.items.every((item) => item.status === "delivered")
        ? order
        : { ...order, status: "awaiting_delivery" };
    }),
  );
  const items = (itemsResult.data ?? []).map(({ orders: _o, ...item }) => ({
    ...item,
    product_name: customerProductName(item.product_name),
  }));
  const validOrders = orders.filter(
    (order) => validOrderStatuses.includes(order.status) && order.payment_status === "confirmed",
  );
  const validOrderIds = new Set(validOrders.map((order) => order.id));
  const eligibleSpentCents = validOrders.reduce(
    (sum, order) => sum + order.loyalty_eligible_cents,
    0,
  );
  const totalSpentCents = validOrders.reduce(
    (sum, order) =>
      sum + order.total_cents + order.wallet_real_used_cents + order.wallet_promo_used_cents,
    0,
  );
  const savingsCents = validOrders.reduce((sum, order) => sum + order.discount_cents, 0);
  const productsBought = items
    .filter((item) => validOrderIds.has(item.order_id))
    .reduce((sum, item) => sum + item.quantity, 0);
  const wallet = walletResult.data ?? [];
  const latestWallet = wallet[0];
  const tiers = tiersResult.data ?? [];
  const achievedTiers = tiers.filter((tier) => eligibleSpentCents >= tier.threshold_cents);
  const currentTier = achievedTiers.at(-1) ?? null;
  const nextTier = tiers.find((tier) => eligibleSpentCents < tier.threshold_cents) ?? null;
  const points = pointsResult.data ?? [];
  // Saldo: todos os lançamentos de produção do dono da sessão; o histórico acima segue limitado a 200.
  const pointsBalance = await sumCustomerPoints(db as never, userId);
  const cashback = wallet.filter((entry) => entry.entry_type === "cashback");
  const settings = Object.fromEntries(
    (settingsResult.data ?? []).map((row) => [row.key, row.value]),
  );

  return {
    profile: profileResult.data,
    orders,
    items,
    wallet,
    tiers,
    benefits: benefitsResult.data ?? [],
    milestones: milestonesResult.data ?? [],
    payments: paymentsResult.data ?? [],
    campaigns: campaignsResult.data ?? [],
    favorites: favoritesResult.data ?? [],
    tickets: ticketsResult.data ?? [],
    activities: (activitiesResult.data ?? []).map((row) => ({
      ...row,
      ip: row.ip == null ? null : String(row.ip),
    })),
    coupons: couponsResult.data ?? [],
    menu: menuResult.data ?? [],
    banners: bannersResult.data ?? [],
    supplierApplication: supplierResult.data,
    points,
    notifications: notificationsResult.data ?? [],
    preferences: preferencesResult.data,
    faq: faqResult.data ?? [],
    referrals: referralsResult.data ?? [],
    ticketMessages: (ticketMessagesResult.data ?? []).map(({ support_tickets: _t, ...m }) => m),
    settings,
    cashback,
    metrics: {
      pointsBalance,
      unreadNotifications: (notificationsResult.data ?? []).filter((item) => !item.read_at).length,
      cashbackEarnedCents: cashback.reduce(
        (sum, entry) => sum + entry.promo_amount_cents + entry.real_amount_cents,
        0,
      ),
      referralsTotal: (referralsResult.data ?? []).length,
      referralsQualified: (referralsResult.data ?? []).filter((item) => item.status === "qualified")
        .length,
      totalSpentCents,
      eligibleSpentCents,
      totalOrders: orders.length,
      productsBought,
      savingsCents,
      walletRealCents: latestWallet?.real_balance_after_cents ?? 0,
      walletPromoCents: latestWallet?.promo_balance_after_cents ?? 0,
      currentTier,
      nextTier,
    },
  };
}

export const updateCustomerProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        displayName: z.string().trim().min(2).max(80),
        phone: z.string().trim().min(8).max(24),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update({ display_name: data.displayName, phone: data.phone })
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const completeCustomerProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({ phone: z.string().trim().min(8).max(24), cpf: z.string().trim().optional() })
      .superRefine((value, ctx) => {
        if (value.cpf && !isValidCpf(value.cpf))
          ctx.addIssue({ code: "custom", path: ["cpf"], message: "CPF inválido" });
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update(data.cpf ? { phone: data.phone, cpf: digitsOnly(data.cpf) } : { phone: data.phone })
      .eq("user_id", context.userId);
    if (error)
      throw new Error(
        error.code === "23505" ? "Este CPF já está vinculado a outra conta." : error.message,
      );
    return { ok: true };
  });

export const submitSupplierApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({ cnpj: z.string().trim(), legalName: z.string().trim().min(2).max(160) })
      .superRefine((value, ctx) => {
        if (!isValidCnpj(value.cnpj))
          ctx.addIssue({ code: "custom", path: ["cnpj"], message: "CNPJ inválido" });
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("supplier_applications").insert({
      user_id: context.userId,
      cnpj: digitsOnly(data.cnpj),
      legal_name: data.legalName,
      status: "pending",
    });
    if (error)
      throw new Error(
        error.code === "23505"
          ? "Já existe uma solicitação para este usuário ou CNPJ."
          : error.message,
      );
    return { ok: true };
  });

export const toggleFavorite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ productId: z.number().int().positive(), active: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    if (data.active) {
      const { error } = await context.supabase
        .from("favorites")
        .insert({ product_id: data.productId, user_id: context.userId });
      if (error && error.code !== "23505") throw new Error(error.message);
    } else {
      const { error } = await context.supabase
        .from("favorites")
        .delete()
        .eq("product_id", data.productId)
        .eq("user_id", context.userId);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const openSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        subject: z.string().trim().min(3).max(160),
        message: z.string().trim().min(1).max(5000),
        category: z.string().trim().max(60).optional(),
        orderId: z.string().uuid().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: ticket, error } = await context.supabase
      .from("support_tickets")
      .insert({
        subject: data.subject,
        user_id: context.userId,
        category: data.category?.trim() || "geral",
        order_id: data.orderId ?? null,
      })
      .select("id")
      .single();
    if (error || !ticket)
      throw new Error(error?.message ?? "Não foi possível abrir o atendimento.");
    const { error: messageError } = await context.supabase.from("support_messages").insert({
      ticket_id: ticket.id,
      sender_user_id: context.userId,
      sender_kind: "customer",
      body: data.message,
    });
    if (messageError) throw new Error(messageError.message);
    return { id: ticket.id };
  });

export const prepareCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({ items: checkoutItemsSchema, couponCode: z.string().trim().max(40).optional() })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    // Devolve ao estoque unidades de PIX vencido ANTES de ler a disponibilidade.
    {
      const { releaseExpiredPixOrders } = await import("@/lib/sicoob.server");
      await Promise.race([releaseExpiredPixOrders(), new Promise((r) => setTimeout(r, 4000))]);
    }
    const ids = [...new Set(data.items.map((item) => item.productId))];
    const { data: products, error } = await context.supabase
      .from("products")
      .select("id,name,price_cents,stock,active,visible,archived_at,category_id")
      .in("id", ids);
    if (error) throw new Error(error.message);
    const rows = products ?? [];
    const lines = data.items.map((item) => {
      const product = rows.find((row) => row.id === item.productId);
      if (!product || !product.active || !product.visible || product.archived_at)
        return {
          productId: item.productId,
          quantity: item.quantity,
          available: false,
          name: "Produto indisponível",
          unitPriceCents: 0,
          totalCents: 0,
          categoryId: null as string | null,
        };
      // Sob encomenda: disponível mesmo acima do estoque — retirada no atendimento.
      const available =
        !isWhatsappOrder(product.id) &&
        (isMadeToOrder(product.id) || product.stock >= item.quantity);
      const unitPriceCents = quantityUnitPriceCents(product.id, item.quantity, product.price_cents);
      return {
        productId: item.productId,
        quantity: item.quantity,
        available,
        name: customerProductName(product.name),
        unitPriceCents,
        totalCents: unitPriceCents * item.quantity,
        categoryId: (product.category_id as string | null) ?? null,
      };
    });
    const { data: payments } = await context.supabase
      .from("payment_methods")
      .select("*")
      .order("sort_order");
    const { sicoobCheckoutAllowed } = await import("@/lib/sicoob.server");
    const sicoob = await sicoobCheckoutAllowed(context);
    // Ao abrir o checkout, "acorda" a ponte e o acesso ao banco antes do clique em pagar (no máx. 1,5 s de espera aqui).
    // Também devolve ao estoque pedidos cujo PIX venceu (3 min) antes de mostrar a disponibilidade.
    const { warmSicoobBridge, releaseExpiredPixOrders } = await import("@/lib/sicoob.server");
    if (sicoob) await warmSicoobBridge(1500);
    // PIX passa só pelo Sicoob (sem CPF); o caminho antigo exigia CPF e está recusado pelo provedor.
    const pixProvider: "sicoob" | "asaas" | null = sicoob ? "sicoob" : null;
    // Provedor real das cobranças novas (hoje Asaas): define o mínimo de R$ 5,00 exigido por ele.
    const { pixProvider: activePixProvider } = await import("@/lib/pix-provider.server");
    const pixMinCents = (await activePixProvider()) === "asaas" ? 500 : null;
    const subtotalCents = lines.reduce((sum, line) => sum + line.totalCents, 0);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { computeBenefit } = await import("@/lib/benefits.server");
    const benefit = await computeBenefit(
      supabaseAdmin,
      context.userId,
      lines
        .filter((l) => l.available)
        .map((l) => ({
          product_id: l.productId,
          total_cents: l.totalCents,
          category_id: l.categoryId,
          quantity: l.quantity,
        })),
      data.couponCode,
    );
    return {
      lines,
      subtotalCents,
      discountCents: benefit.discountCents,
      totalCents: subtotalCents - benefit.discountCents,
      benefitLabel: benefit.label,
      benefitApplied: benefit.applied,
      couponError: benefit.couponError,
      couponMatched: Boolean(benefit.coupon),
      payments: payments ?? [],
      ready: lines.every((line) => line.available) && lines.length > 0,
      pixReady: pixProvider !== null,
      pixProvider,
      pixMinCents,
      walletPayAllowed:
        (await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }))
          .data === true,
    };
  });

/** Cria o pedido (aguardando pagamento PIX). Preços e estoque sempre recalculados no servidor. */
export const createCheckoutOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ idempotencyKey: z.string().uuid(), items: checkoutItemsSchema }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { createCheckoutOrderCore } = await import("@/lib/checkout.server");
    return createCheckoutOrderCore(context, data);
  });
export const replySupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({ ticketId: z.string().uuid(), message: z.string().trim().min(1).max(5000) })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: ticket, error: ticketError } = await context.supabase
      .from("support_tickets")
      .select("id,status")
      .eq("id", data.ticketId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (ticketError) throw new Error(ticketError.message);
    if (!ticket) throw new Error("Atendimento não encontrado.");
    if (ticket.status === "closed") throw new Error("Este atendimento está encerrado.");
    const { error } = await context.supabase.from("support_messages").insert({
      ticket_id: ticket.id,
      sender_user_id: context.userId,
      sender_kind: "customer",
      body: data.message,
    });
    if (error) throw new Error(error.message);
    await context.supabase
      .from("support_tickets")
      .update({ last_reply_at: new Date().toISOString() })
      .eq("id", ticket.id)
      .eq("user_id", context.userId);
    return { ok: true };
  });

export const closeSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ ticketId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("support_tickets")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", data.ticketId)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ ids: z.array(z.string().uuid()).max(100).optional() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    let query = context.supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", context.userId)
      .is("read_at", null);
    if (data.ids?.length) query = query.in("id", data.ids);
    const { error } = await query;
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updateCustomerPreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        emailOrders: z.boolean(),
        emailMarketing: z.boolean(),
        whatsappUpdates: z.boolean(),
        productAlerts: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("customer_preferences").upsert(
      {
        user_id: context.userId,
        email_orders: data.emailOrders,
        email_marketing: data.emailMarketing,
        whatsapp_updates: data.whatsappUpdates,
        product_alerts: data.productAlerts,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Sino do cabeçalho: notificações do próprio cliente (RLS por auth.uid()). */
export const listMyNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("notifications")
      .select("id,title,body,kind,link,read_at,created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(15);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
