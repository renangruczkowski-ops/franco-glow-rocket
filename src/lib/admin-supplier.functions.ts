import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Fornecedor é classificação comercial — NUNCA concede role/permissão administrativa. Só Super Admin altera. */
async function superAdmin(context: { supabase: unknown; userId: string }) {
  const { data, error } = await (
    context.supabase as {
      rpc: (
        name: "is_super_admin",
        args: { _user_id: string },
      ) => PromiseLike<{ data: unknown; error: unknown }>;
    }
  ).rpc("is_super_admin", { _user_id: context.userId });
  if (error) throw new Error("Não foi possível verificar sua permissão. Tente novamente.");
  if (!data) throw new Error("Somente Super Admin.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any; // eslint-disable-line @typescript-eslint/no-explicit-any
}
const audit = async (
  db: any,
  actor: string,
  action: string,
  id: string,
  before: unknown,
  after: unknown,
) =>
  // eslint-disable-line @typescript-eslint/no-explicit-any
  db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: "supplier",
    entity_id: id,
    before_data: before,
    after_data: after,
  });

export const getSupplierProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { data: row, error } = await db
      .from("supplier_profiles")
      .select("active,discount_basis_points,admin_note,updated_at")
      .eq("user_id", data.userId)
      .maybeSingle();
    if (error) throw new Error("Não foi possível carregar a classificação de fornecedor.");
    return { profile: row ?? null };
  });

export const setSupplierProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        enabled: z.boolean(),
        active: z.boolean(),
        discountPercent: z.number().min(0).max(90),
        note: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { data: before } = await db
      .from("supplier_profiles")
      .select("*")
      .eq("user_id", data.userId)
      .maybeSingle();
    if (!data.enabled) {
      await db.from("supplier_profiles").delete().eq("user_id", data.userId);
      await audit(db, context.userId, "supplier.unset", data.userId, before, null);
      return { ok: true };
    }
    const row = {
      user_id: data.userId,
      active: data.active,
      discount_basis_points: Math.round(data.discountPercent * 100),
      admin_note: data.note || null,
      updated_by: context.userId,
    };
    const { error } = await db.from("supplier_profiles").upsert(row);
    if (error) throw new Error("Não foi possível salvar o fornecedor.");
    await audit(
      db,
      context.userId,
      before ? "supplier.update" : "supplier.set",
      data.userId,
      before,
      row,
    );
    return { ok: true };
  });

export const getSupplierSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await superAdmin(context);
    const { supplierEligibleCategories } = await import("@/lib/benefits.server");
    const [cats, categoriesResult, suppliersResult, couponsResult] = await Promise.all([
      supplierEligibleCategories(db),
      db.from("product_categories").select("id,name").order("sort_order"),
      db.from("supplier_profiles").select("user_id,active,discount_basis_points"),
      db
        .from("coupons")
        .select(
          "id,code,restricted_user_id,eligible_category_ids,active,discount_kind,discount_value",
        )
        .not("restricted_user_id", "is", null),
    ]);
    const { data: rules, error: rulesError } = await db
      .from("coupon_product_rules")
      .select("coupon_id,product_id,discount_cents_per_unit");
    if (categoriesResult.error || suppliersResult.error || couponsResult.error || rulesError)
      throw new Error("Não foi possível carregar as configurações de fornecedor.");
    const categories = categoriesResult.data,
      suppliers = suppliersResult.data,
      coupons = couponsResult.data;
    return {
      eligibleCategoryIds: cats,
      categories: categories ?? [],
      suppliers: suppliers ?? [],
      personalCoupons: coupons ?? [],
      couponProductRules: rules ?? [],
    };
  });

/** Regras de desconto por produto (valor fixo por unidade) de um cupom. Só Super Admin; auditado. */
export const setCouponProductRules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        couponId: z.string().uuid(),
        rules: z
          .array(
            z.object({
              productId: z.number().int().positive(),
              discountCents: z.number().int().positive().max(100000000),
            }),
          )
          .max(50),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { data: coupon } = await db
      .from("coupons")
      .select("id,code")
      .eq("id", data.couponId)
      .maybeSingle();
    if (!coupon) throw new Error("Cupom não encontrado.");
    const ids = data.rules.map((r) => r.productId);
    if (ids.length) {
      const { data: products } = await db.from("products").select("id").in("id", ids);
      const found = new Set((products ?? []).map((p: { id: number }) => Number(p.id)));
      const missing = ids.filter((id) => !found.has(id));
      if (missing.length) throw new Error(`Produto(s) não encontrado(s): ${missing.join(", ")}.`);
    }
    const { data: before } = await db
      .from("coupon_product_rules")
      .select("product_id,discount_cents_per_unit")
      .eq("coupon_id", data.couponId);
    const { error: delErr } = await db
      .from("coupon_product_rules")
      .delete()
      .eq("coupon_id", data.couponId);
    if (delErr) throw new Error("Não foi possível salvar as regras do cupom.");
    if (data.rules.length) {
      const { error } = await db.from("coupon_product_rules").insert(
        data.rules.map((r) => ({
          coupon_id: data.couponId,
          product_id: r.productId,
          discount_cents_per_unit: r.discountCents,
        })),
      );
      if (error) throw new Error("Não foi possível salvar as regras do cupom.");
    }
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "coupon.product_rules",
      entity_type: "coupon",
      entity_id: data.couponId,
      before_data: before ?? [],
      after_data: data.rules,
    });
    return { ok: true };
  });

export const setSupplierEligibleCategories = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ categoryIds: z.array(z.string().uuid()).max(50) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { SUPPLIER_ELIGIBLE_KEY, supplierEligibleCategories } =
      await import("@/lib/benefits.server");
    const before = await supplierEligibleCategories(db);
    const { error } = await db.from("site_settings").upsert(
      {
        key: SUPPLIER_ELIGIBLE_KEY,
        value: data.categoryIds,
        group_name: "fornecedor",
        label: "Categorias com desconto de fornecedor",
        is_public: false,
        updated_by: context.userId,
      } as never,
      { onConflict: "key" },
    );
    if (error) console.error("[supplier.categories]", error.message);
    if (error) throw new Error("Não foi possível salvar as categorias.");
    await audit(
      db,
      context.userId,
      "supplier.eligible_categories",
      "settings",
      before,
      data.categoryIds,
    );
    return { ok: true };
  });

/** Cupom pessoal: vincula ao ID da conta (não ao nome). */
export const setCouponOwner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        couponId: z.string().uuid(),
        userId: z.string().uuid().nullable(),
        categoryIds: z.array(z.string().uuid()).max(50),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await superAdmin(context);
    const { data: before } = await db
      .from("coupons")
      .select("restricted_user_id,eligible_category_ids")
      .eq("id", data.couponId)
      .maybeSingle();
    const { error } = await db
      .from("coupons")
      .update({ restricted_user_id: data.userId, eligible_category_ids: data.categoryIds })
      .eq("id", data.couponId);
    if (error) throw new Error("Não foi possível salvar o cupom.");
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "coupon.owner",
      entity_type: "coupon",
      entity_id: data.couponId,
      before_data: before,
      after_data: { restricted_user_id: data.userId, eligible_category_ids: data.categoryIds },
    });
    return { ok: true };
  });
