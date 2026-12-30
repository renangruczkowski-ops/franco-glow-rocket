import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";
import {
  assertManualUnblockAllowed,
  IDENTITY_HOLD_REASON,
  isIdentityHold,
  missingAccountData,
} from "./account-verification";

type Ctx = { userId: string; claims: Record<string, unknown> };

async function admin(context: Ctx, permission: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const aal =
    typeof context.claims["aal"] === "string" ? (context.claims["aal"] as string) : "aal1";
  if (ADMIN_MFA_REQUIRED && aal !== "aal2")
    throw new Error("Verificação em duas etapas obrigatória para esta ação.");
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  if (error) throw new Error("Não foi possível validar o acesso administrativo.");
  const roles = (roleRows ?? []).map((r) => r.role);
  if (roles.length === 0) throw new Error("Acesso restrito.");
  if (!roles.includes("super_admin")) {
    const { data: perms } = await supabaseAdmin
      .from("role_permissions")
      .select("permission")
      .in("role", roles);
    const allowed = new Set((perms ?? []).map((p) => p.permission));
    if (!allowed.has(permission)) throw new Error("Você não tem permissão para esta ação.");
  }
  return supabaseAdmin;
}

async function audit(
  db: Awaited<ReturnType<typeof admin>>,
  actor: string,
  action: string,
  entityType: string,
  entityId: string | null,
  before: unknown,
  after: unknown,
  reason?: string,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: entityType,
    entity_id: entityId,
    before_data: before as never,
    after_data: after as never,
    reason: reason ?? null,
  });
}

/* ---------------- Catálogo ---------------- */

export const listCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "catalog:read");
    const [products, categories] = await Promise.all([
      db
        .from("products")
        .select(
          "id,name,description,category,category_id,platform,price_cents,cost_cents,compare_at_cents,stock,points_per_unit,active,archived_at,source_type,delivery_type",
        )
        .order("id", { ascending: false })
        .limit(500),
      db
        .from("product_categories")
        .select("id,name,slug,description,active,sort_order")
        .order("sort_order"),
    ]);
    if (products.error || categories.error)
      throw new Error("Não foi possível carregar o catálogo.");
    return { products: products.data ?? [], categories: categories.data ?? [] };
  });

const productSchema = z.object({
  id: z.number().optional(),
  name: z.string().min(2).max(160),
  description: z.string().min(2).max(2000),
  category: z.string().min(1).max(80),
  categoryId: z.string().uuid().nullable().optional(),
  platform: z.string().min(1).max(80),
  priceCents: z.number().int().min(0),
  costCents: z.number().int().min(0).nullable().optional(),
  compareAtCents: z.number().int().min(0).nullable().optional(),
  stock: z.number().int().min(0),
  pointsPerUnit: z.number().int().min(0),
  active: z.boolean(),
  sourceType: z.enum(["own", "supplier", "api"]),
  deliveryType: z.enum(["manual", "digital_stock", "api"]),
});

export const saveProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => productSchema.parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const row = {
      name: data.name,
      description: data.description,
      category: data.category,
      category_id: data.categoryId ?? null,
      platform: data.platform,
      price_cents: data.priceCents,
      cost_cents: data.costCents ?? null,
      compare_at_cents: data.compareAtCents ?? null,
      stock: data.stock,
      points_per_unit: data.pointsPerUnit,
      active: data.active,
      source_type: data.sourceType,
      delivery_type: data.deliveryType,
      source_kind:
        data.sourceType === "supplier"
          ? "intermediated"
          : data.sourceType === "api"
            ? "supplier_api"
            : "own",
      updated_at: new Date().toISOString(),
    };
    if (data.id) {
      const { data: before } = await db
        .from("products")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      const { data: after, error } = await db
        .from("products")
        .update(row)
        .eq("id", data.id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      await audit(db, context.userId, "product.update", "product", String(data.id), before, after);
      return { id: data.id };
    }
    const { data: after, error } = await db.from("products").insert(row).select().maybeSingle();
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      "product.create",
      "product",
      String(after?.id ?? ""),
      null,
      after,
    );
    return { id: after?.id as number };
  });

export const setProductArchived = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ id: z.number(), archived: z.boolean(), reason: z.string().max(300).optional() })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: before } = await db.from("products").select("*").eq("id", data.id).maybeSingle();
    const { error } = await db
      .from("products")
      .update({
        archived_at: data.archived ? new Date().toISOString() : null,
        active: data.archived ? false : (before?.active ?? true),
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      data.archived ? "product.archive" : "product.restore",
      "product",
      String(data.id),
      before,
      null,
      data.reason,
    );
    return { ok: true };
  });

export const saveCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        name: z.string().min(2).max(80),
        slug: z
          .string()
          .min(2)
          .max(80)
          .regex(/^[a-z0-9-]+$/),
        description: z.string().max(400).optional(),
        active: z.boolean(),
        sortOrder: z.number().int().min(0),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const row = {
      name: data.name,
      slug: data.slug,
      description: data.description ?? null,
      active: data.active,
      sort_order: data.sortOrder,
      updated_at: new Date().toISOString(),
    };
    const q = data.id
      ? await db.from("product_categories").update(row).eq("id", data.id).select().maybeSingle()
      : await db.from("product_categories").insert(row).select().maybeSingle();
    if (q.error) throw new Error(q.error.message);
    await audit(
      db,
      context.userId,
      data.id ? "category.update" : "category.create",
      "category",
      String(q.data?.id ?? ""),
      null,
      q.data,
    );
    return { id: q.data?.id as string };
  });

/* ---------------- Estoque digital ---------------- */

export const listInventory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "inventory:read");
    const [batches, items, products] = await Promise.all([
      db
        .from("inventory_batches")
        .select("id,label,product_id,environment,status,source,created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      db.from("inventory_items").select("id,batch_id,product_id,status").limit(5000),
      db.from("products").select("id,name").order("name").limit(500),
    ]);
    if (batches.error || items.error || products.error)
      throw new Error("Não foi possível carregar o estoque.");
    const counts = new Map<
      string,
      { available: number; reserved: number; sold: number; disabled: number }
    >();
    for (const item of items.data ?? []) {
      const c = counts.get(item.batch_id) ?? { available: 0, reserved: 0, sold: 0, disabled: 0 };
      c[item.status as keyof typeof c] += 1;
      counts.set(item.batch_id, c);
    }
    return {
      products: products.data ?? [],
      batches: (batches.data ?? []).map((b) => ({
        ...b,
        counts: counts.get(b.id) ?? { available: 0, reserved: 0, sold: 0, disabled: 0 },
      })),
    };
  });

export const createInventoryBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        productId: z.number(),
        label: z.string().min(2).max(120),
        environment: z.enum(["production", "sandbox"]),
        source: z.string().min(2).max(80),
        units: z.array(z.string().min(1).max(4000)).min(1).max(500),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: batch, error } = await db
      .from("inventory_batches")
      .insert({
        product_id: data.productId,
        label: data.label,
        environment: data.environment,
        status: "active",
        source: data.source,
        created_by: context.userId,
      })
      .select()
      .maybeSingle();
    if (error || !batch) throw new Error(error?.message ?? "Não foi possível criar o lote.");
    const rows = data.units.map((unit, index) => ({
      batch_id: batch.id,
      product_id: data.productId,
      status: "available",
      secret_payload: { value: unit } as never,
      fingerprint: `${batch.id}:${index}`,
    }));
    const { error: itemsError } = await db.from("inventory_items").insert(rows);
    if (itemsError) throw new Error(itemsError.message);
    await audit(db, context.userId, "inventory.batch.create", "inventory_batch", batch.id, null, {
      label: data.label,
      units: rows.length,
      environment: data.environment,
    });
    return { id: batch.id as string, units: rows.length };
  });

export const setBatchStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), status: z.enum(["active", "paused", "closed"]) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { error } = await db
      .from("inventory_batches")
      .update({ status: data.status })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "inventory.batch.status", "inventory_batch", data.id, null, {
      status: data.status,
    });
    return { ok: true };
  });

/* ---------------- Pedidos ---------------- */

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "orders:read");
    const { data, error } = await db
      .from("orders")
      .select(
        "id,order_number,user_id,status,payment_status,total_cents,payment_method,environment,created_at,order_items(product_name,quantity,total_cents)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error("Não foi possível carregar os pedidos.");
    const ids = [...new Set((data ?? []).map((o) => o.user_id))];
    const { data: people } = ids.length
      ? await db.from("profiles").select("user_id,username,email").in("user_id", ids)
      : { data: [] };
    const byUser = new Map((people ?? []).map((p) => [p.user_id, p]));
    return (data ?? []).map((o) => ({
      ...o,
      customer: byUser.get(o.user_id)?.username ?? "—",
      customerEmail: byUser.get(o.user_id)?.email ?? "",
    }));
  });

export const updateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum([
          "awaiting_payment",
          "paid",
          "processing",
          "awaiting_delivery",
          "delivered",
          "completed",
          "cancelled",
          "refunded",
        ]),
        reason: z.string().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:write");
    const { data: before } = await db.from("orders").select("*").eq("id", data.id).maybeSingle();
    const { error } = await db
      .from("orders")
      .update({ status: data.status, updated_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      "order.status",
      "order",
      data.id,
      before,
      { status: data.status },
      data.reason,
    );
    return { ok: true };
  });

/* ---------------- Clientes ---------------- */

export const listCustomers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "customers:read");
    const { data, error } = await db
      .from("profiles")
      .select(
        "user_id,username,display_name,email,phone,cpf,account_status,blocked_reason,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw new Error("Não foi possível carregar os clientes.");
    const ids = (data ?? []).map((p) => p.user_id);
    // Total gasto: só pedidos reais (Produção), pagamento confirmado, não cancelados; cada pedido contado uma vez.
    // Soma valor pago externamente + saldo real da carteira; promocional não é dinheiro recebido. Estornos vinculados ao pedido são descontados.
    const spent = new Map<string, number>();
    if (ids.length) {
      const { data: orders } = await db
        .from("orders")
        .select(
          "id,user_id,total_cents,wallet_real_used_cents,status,payment_status,environment,benefit_snapshot",
        )
        .in("user_id", ids)
        .eq("environment", "production")
        .eq("payment_status", "confirmed")
        .neq("status", "cancelled");
      const seen = new Set<string>();
      const orderUser = new Map<string, string>();
      for (const o of orders ?? []) {
        const snap = (o.benefit_snapshot ?? {}) as Record<string, unknown>;
        // Compras de teste (marcadas pelo sistema no pedido) nunca contam como gasto real.
        if (snap["test_purchase"] === true || snap["paid_with"] === "sandbox_wallet") continue;
        if (seen.has(o.id)) continue;
        seen.add(o.id);
        orderUser.set(o.id, o.user_id);
        spent.set(
          o.user_id,
          (spent.get(o.user_id) ?? 0) + Number(o.total_cents) + Number(o.wallet_real_used_cents),
        );
      }
      if (orderUser.size) {
        const { data: refunds } = await db
          .from("wallet_ledger")
          .select("id,reference_id,real_amount_cents")
          .eq("entry_type", "refund")
          .eq("environment", "production")
          .in("reference_id", [...orderUser.keys()]);
        for (const r of refunds ?? []) {
          const u = orderUser.get(String(r.reference_id));
          if (u)
            spent.set(u, Math.max(0, (spent.get(u) ?? 0) - Math.abs(Number(r.real_amount_cents))));
        }
      }
    }
    const mask = (c: string | null) =>
      c && /^\d{11}$/.test(c) ? `***.${c.slice(3, 6)}.***-${c.slice(9)}` : null;
    // Fornecedores ativos ganham selo e destaque na lista de clientes.
    const { data: sup } = ids.length
      ? await db.from("supplier_profiles").select("user_id").eq("active", true).in("user_id", ids)
      : { data: [] as Array<{ user_id: string }> };
    const suppliers = new Set((sup ?? []).map((r) => r.user_id));
    return (data ?? []).map(({ cpf, ...p }) => ({
      ...p,
      missing_data: missingAccountData({ ...p, cpf }),
      identity_hold: isIdentityHold(p.blocked_reason),
      cpf_masked: mask(cpf),
      spent_cents: spent.get(p.user_id) ?? 0,
      is_supplier: suppliers.has(p.user_id),
    }));
  });

export const setCustomerBlocked = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        blocked: z.boolean(),
        verificationRequired: z.boolean().optional(),
        reason: z.string().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "customers:write");
    const current = await db
      .from("profiles")
      .select("blocked_reason")
      .eq("user_id", data.userId)
      .single();
    if (current.error || !current.data) throw new Error("Não foi possível conferir a conta.");
    if (!data.blocked) assertManualUnblockAllowed(current.data.blocked_reason);
    const reason = data.verificationRequired
      ? `${IDENTITY_HOLD_REASON} nome correspondente ao CPF e WhatsApp confirmado por código.`
      : isIdentityHold(current.data.blocked_reason)
        ? current.data.blocked_reason
        : (data.reason ?? "Bloqueio administrativo");
    const { error } = await db
      .from("profiles")
      .update({
        account_status: data.blocked ? "blocked" : "active",
        blocked_at: data.blocked ? new Date().toISOString() : null,
        blocked_reason: data.blocked ? reason : null,
      })
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      data.blocked ? "customer.block" : "customer.unblock",
      "profile",
      data.userId,
      null,
      null,
      data.reason,
    );
    return { ok: true };
  });

/* ---------------- Auditoria ---------------- */

export const listAuditLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "security:read");
    const { data, error } = await db
      .from("admin_audit_log")
      .select("id,action,entity_type,entity_id,reason,created_at,actor_user_id")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Não foi possível carregar a auditoria.");
    return data ?? [];
  });
