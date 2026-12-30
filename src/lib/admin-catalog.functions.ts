import { mergeStorefrontMeta, storefrontMetaSchema } from "@/lib/product-attributes";
import { requestIp } from "@/lib/request-ip";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import {
  cascadedLabels,
  classifyDeletion,
  dependentLabels,
  type DeletionCounts,
} from "@/lib/product-deletion";
import { isFinalReservation } from "@/lib/batch-removal";
import { isRealPaidOrder } from "@/lib/finance-metrics";
import { safeIlikeTerm } from "@/lib/pg-search";

type Db = Awaited<ReturnType<typeof admin>>;

async function audit(
  db: Db,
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

function friendlyProductError(msg: string) {
  console.error("[saveProductFull]", msg);
  if (msg.includes("products_sku_unique")) return "SKU já utilizado por outro produto.";
  if (msg.includes("schema cache") || msg.includes("column"))
    return "Não foi possível salvar o produto: o cadastro está desatualizado. Tente novamente em instantes.";
  return "Não foi possível salvar o produto. Confira os campos e tente novamente.";
}

const SORTS: Record<string, { column: string; ascending: boolean }> = {
  recent: { column: "updated_at", ascending: false },
  name: { column: "name", ascending: true },
  price_asc: { column: "price_cents", ascending: true },
  price_desc: { column: "price_cents", ascending: false },
  stock: { column: "stock", ascending: true },
};

/* ---------------- Catálogo paginado ---------------- */

export const listCatalogPage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        search: z.string().trim().max(120).default(""),
        category: z.string().trim().max(80).default(""),
        status: z.enum(["all", "active", "inactive", "archived", "low_stock"]).default("all"),
        visibility: z.enum(["all", "visible", "hidden"]).default("all"),
        sort: z.enum(["recent", "name", "price_asc", "price_desc", "stock"]).default("recent"),
        page: z.number().int().min(1).default(1),
        pageSize: z.number().int().min(5).max(100).default(20),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:read");
    let query = db
      .from("products")
      .select("*", { count: "exact" })
      .is("deleted_at" as never, null as never);
    // Termo numérico também procura pelo ID exato do produto.
    const term = safeIlikeTerm(data.search);
    const idTerm = /^\d{1,9}$/.test(term) ? `id.eq.${term},` : "";
    if (term)
      query = query.or(
        `${idTerm}name.ilike.%${term}%,sku.ilike.%${term}%,platform.ilike.%${term}%,category.ilike.%${term}%`,
      );
    if (data.category) query = query.eq("category", data.category);
    if (data.visibility === "visible") query = query.eq("visible" as never, true as never);
    if (data.visibility === "hidden") query = query.eq("visible" as never, false as never);
    if (data.status === "active") query = query.eq("active", true).is("archived_at", null);
    if (data.status === "inactive") query = query.eq("active", false).is("archived_at", null);
    if (data.status === "archived") query = query.not("archived_at", "is", null);
    if (data.status === "low_stock") query = query.eq("active", true).lte("stock", 3);
    const sort = SORTS[data.sort] ?? SORTS["recent"]!;
    const from = (data.page - 1) * data.pageSize;
    const [{ data: products, error, count }, { data: categories }] = await Promise.all([
      query
        .order(sort.column, { ascending: sort.ascending })
        .order("id", { ascending: true })
        .range(from, from + data.pageSize - 1),
      db
        .from("product_categories")
        .select("id,name,slug,description,active,visible,sort_order")
        .order("sort_order"),
    ]);
    if (error) throw new Error("Não foi possível carregar o catálogo.");
    let categoryRows = categories ?? [];
    if (categoryRows.length === 0) {
      const { data: names } = await db.from("products").select("category").limit(500);
      const unique = [...new Set((names ?? []).map((r) => r.category).filter(Boolean))].sort();
      categoryRows = unique.map((name, index) => ({
        id: name,
        name,
        slug: name,
        description: null,
        active: true,
        visible: true,
        sort_order: index,
      }));
    }
    return { products: products ?? [], total: count ?? 0, categories: categoryRows };
  });

/* ---------------- Produto completo ---------------- */

const galleryItem = z.string().trim().url().max(1000);
const productSchema = z
  .object({
    id: z.number().int().optional(),
    name: z.string().trim().min(2).max(140),
    description: z.string().trim().max(2000).default(""),
    category: z.string().trim().min(1).max(80),
    categoryId: z.string().uuid().nullish(),
    platform: z.string().trim().max(60).default(""),
    sku: z
      .string()
      .trim()
      .max(60)
      .regex(/^[A-Za-z0-9-_.]*$/, "SKU inválido")
      .nullish(),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
    gallery: z.array(galleryItem).max(8).default([]),
    priceCents: z.number().int().min(0),
    costCents: z.number().int().min(0).nullish(),
    compareAtCents: z.number().int().min(0).nullish(),
    promoPriceCents: z.number().int().min(0).nullish(),
    promoStartsAt: z.string().datetime().nullish(),
    promoEndsAt: z.string().datetime().nullish(),
    stock: z.number().int().min(0),
    pointsPerUnit: z.number().int().min(0).max(100000),
    active: z.boolean(),
    visible: z.boolean().default(true),
    sourceType: z.enum(["own", "supplier", "api"]),
    deliveryType: z.enum(["manual", "digital_stock", "api"]),
    storefront: storefrontMetaSchema.optional(),
    // Ambiente só vale na criação; depois o banco congela o valor (guard_product_sandbox_flag).
    environment: z.enum(["production", "sandbox"]).default("production"),
  })
  .superRefine((value, ctx) => {
    if (!value.id && value.environment === "sandbox" && value.sourceType !== "own") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Produto sandbox precisa ter origem própria.",
      });
    }
    if (value.promoPriceCents != null && value.promoPriceCents >= value.priceCents) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Preço promocional deve ser menor que o preço cheio.",
      });
    }
    if (
      value.promoStartsAt &&
      value.promoEndsAt &&
      new Date(value.promoEndsAt) <= new Date(value.promoStartsAt)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "O fim da promoção deve ser depois do início.",
      });
    }
  });

export const saveProductFull = createServerFn({ method: "POST" })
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
      sku: data.sku?.trim() ? data.sku.trim() : null,
      tags: data.tags,
      gallery: data.gallery,
      price_cents: data.priceCents,
      cost_cents: data.costCents ?? null,
      compare_at_cents: data.compareAtCents ?? null,
      promo_price_cents: data.promoPriceCents ?? null,
      promo_starts_at: data.promoStartsAt ?? null,
      promo_ends_at: data.promoEndsAt ?? null,
      stock: data.stock,
      points_per_unit: data.pointsPerUnit,
      active: data.active,
      visible: data.visible,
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
      const { data: before, error: beforeError } = await db
        .from("products")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      if (beforeError || !before)
        throw new Error("Não foi possível conferir o produto antes de salvar.");
      // Produto sandbox nunca aparece na loja.
      if ((before as { is_sandbox?: boolean } | null)?.is_sandbox) row.visible = false;
      // Só mexe em tag/list/rank; demais chaves do JSON são preservadas.
      if (data.storefront)
        (row as Record<string, unknown>)["attributes"] = mergeStorefrontMeta(
          before?.attributes,
          data.storefront,
        );
      const { revokeRemovedProductImages } = await import("@/lib/product-image-revocation.server");
      await revokeRemovedProductImages(
        db,
        data.id,
        before.gallery,
        data.gallery,
        process.env["SUPABASE_URL"] ?? "",
      );
      // Tipos gerados ainda não incluem as colunas novas; a validação acima garante o formato.
      const { data: after, error } = await db
        .from("products")
        .update(row as never)
        .eq("id", data.id)
        .select()
        .maybeSingle();
      if (error) throw new Error(friendlyProductError(error.message));
      await audit(db, context.userId, "product.update", "product", String(data.id), before, after);
      return { id: data.id };
    }
    if (data.storefront)
      (row as Record<string, unknown>)["attributes"] = mergeStorefrontMeta({}, data.storefront);
    // Sandbox: definido só aqui, no servidor; fica oculto da loja e só aceita lotes/pedidos de teste.
    if (data.environment === "sandbox") {
      row.visible = false;
      (row as Record<string, unknown>)["is_sandbox"] = true;
    }
    const { data: after, error } = await db
      .from("products")
      .insert(row as never)
      .select()
      .maybeSingle();
    if (error) throw new Error(friendlyProductError(error.message));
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

export const bulkProductAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        ids: z.array(z.number().int()).min(1).max(200),
        action: z.enum(["archive", "unarchive", "activate", "deactivate", "show", "hide"]),
        reason: z.string().trim().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const patch =
      data.action === "archive"
        ? { archived_at: new Date().toISOString(), active: false }
        : data.action === "unarchive"
          ? { archived_at: null, active: true }
          : data.action === "show" || data.action === "hide"
            ? { visible: data.action === "show" }
            : { active: data.action === "activate" };
    const { data: before } = await db
      .from("products")
      .select("id,active,visible,archived_at")
      .in("id", data.ids);
    let upd = db
      .from("products")
      .update({ ...patch, updated_at: new Date().toISOString() } as never)
      .in("id", data.ids);
    // Produto sandbox nunca fica visível na loja.
    if (data.action === "show") upd = upd.eq("is_sandbox", false);
    const { error } = await upd;
    if (error) throw new Error(error.message);
    // "before" permite reverter exatamente o estado anterior de cada item.
    await audit(
      db,
      context.userId,
      `product.bulk_${data.action}`,
      "product",
      null,
      before,
      { ids: data.ids, patch },
      data.reason,
    );
    return { ok: true, count: data.ids.length };
  });

/* ---------------- Exclusão em massa ---------------- */

const idsSchema = z.object({ ids: z.array(z.number().int()).min(1).max(200) });

const countBy = (rows: { product_id: number | null }[]) => {
  const map = new Map<number, number>();
  for (const r of rows)
    if (r.product_id != null) map.set(r.product_id, (map.get(r.product_id) ?? 0) + 1);
  return map;
};

/** Apura todos os vínculos de cada produto e classifica: excluir direto, remover dependentes junto ou só arquivar. */
async function deletionImpact(db: Db, ids: number[]) {
  const empty = { data: [] as never[] };
  const [prods, oi, items, batches, moves, images, favs, coupons, formats] = await Promise.all([
    db
      .from("products")
      .select("id,name,stock")
      .in("id", ids)
      .is("deleted_at" as never, null as never),
    db.from("order_items").select("id,product_id,order_id").in("product_id", ids),
    db
      .from("inventory_items")
      .select("id,product_id,status,delivered_at,sold_order_item_id")
      .in("product_id", ids),
    db.from("inventory_batches").select("id,product_id").in("product_id", ids),
    db.from("inventory_movements").select("id,product_id,order_id").in("product_id", ids),
    db
      .from("product_images")
      .select("product_id")
      .in("product_id", ids)
      .then(
        (r) => r,
        () => empty,
      ),
    db
      .from("favorites")
      .select("product_id")
      .in("product_id", ids)
      .then(
        (r) => r,
        () => empty,
      ),
    db
      .from("coupon_product_rules")
      .select("product_id")
      .in("product_id", ids)
      .then(
        (r) => r,
        () => empty,
      ),
    db
      .from("product_delivery_formats")
      .select("product_id")
      .in("product_id", ids)
      .then(
        (r) => r,
        () => empty,
      ),
  ]);
  const oiIds = (oi.data ?? []).map((r) => r.id as string);
  const itemIds = (items.data ?? []).map((r) => r.id as string);
  const [deliveries, resv] = await Promise.all([
    oiIds.length || itemIds.length
      ? db
          .from("order_item_deliveries")
          .select("order_item_id,inventory_item_id,status,secure_payload")
          .or(
            `${oiIds.length ? `order_item_id.in.(${oiIds.join(",")})` : "order_item_id.is.null"},${itemIds.length ? `inventory_item_id.in.(${itemIds.join(",")})` : "inventory_item_id.is.null"}`,
          )
      : Promise.resolve(empty),
    itemIds.length
      ? db
          .from("inventory_reservations")
          .select("inventory_item_id,status")
          .in("inventory_item_id", itemIds)
      : Promise.resolve(empty),
  ]);
  const orderIds = [...new Set((oi.data ?? []).map((r) => r.order_id as string).filter(Boolean))];
  const ordersRes = orderIds.length
    ? await db
        .from("orders")
        .select("id,environment,payment_status,status,benefit_snapshot")
        .in("id", orderIds)
    : empty;
  const orderInfo = new Map(
    (
      (ordersRes.data ?? []) as Array<{
        id: string;
        environment: string | null;
        payment_status: string | null;
        status: string | null;
        benefit_snapshot: unknown;
      }>
    ).map((o) => [o.id, o]),
  );
  const ordersBy = countBy(oi.data ?? []);
  const batchesBy = countBy(batches.data ?? []);
  const movesBy = countBy(moves.data ?? []);
  const orderMovesBy = countBy((moves.data ?? []).filter((m) => m.order_id != null));
  const imagesBy = countBy(images.data ?? []);
  const favsBy = countBy(favs.data ?? []);
  const couponsBy = countBy(coupons.data ?? []);
  const formatsBy = countBy(formats.data ?? []);
  const oiToProduct = new Map((oi.data ?? []).map((r) => [r.id as string, r.product_id as number]));
  const itemToProduct = new Map(
    (items.data ?? []).map((r) => [r.id as string, r.product_id as number]),
  );
  const delBy = new Map<number, number>();
  const pendingDelBy = new Map<number, number>();
  for (const d of (deliveries.data ?? []) as Array<{
    order_item_id: string | null;
    inventory_item_id: string | null;
    status: string | null;
    secure_payload: unknown;
  }>) {
    const pid =
      oiToProduct.get(d.order_item_id as string) ??
      itemToProduct.get(d.inventory_item_id as string);
    if (pid == null) continue;
    delBy.set(pid, (delBy.get(pid) ?? 0) + 1);
    if (d.status !== "delivered" || d.secure_payload == null)
      pendingDelBy.set(pid, (pendingDelBy.get(pid) ?? 0) + 1);
  }
  const resvBy = new Map<number, number>();
  const activeResvBy = new Map<number, number>();
  for (const r of (resv.data ?? []) as Array<{
    inventory_item_id: string;
    status: string | null;
  }>) {
    const pid = itemToProduct.get(r.inventory_item_id as string);
    if (pid == null) continue;
    resvBy.set(pid, (resvBy.get(pid) ?? 0) + 1);
    if (!isFinalReservation(r.status)) activeResvBy.set(pid, (activeResvBy.get(pid) ?? 0) + 1);
  }
  const realOrdersBy = new Map<number, Set<string>>();
  for (const r of oi.data ?? []) {
    const o = orderInfo.get(r.order_id as string);
    if (o && isRealPaidOrder({ ...o, created_at: "", total_cents: 0 })) {
      const set = realOrdersBy.get(r.product_id as number) ?? new Set<string>();
      set.add(o.id);
      realOrdersBy.set(r.product_id as number, set);
    }
  }
  const unitsBy = new Map<number, number>();
  const soldBy = new Map<number, number>();
  for (const it of items.data ?? []) {
    const pid = it.product_id as number;
    unitsBy.set(pid, (unitsBy.get(pid) ?? 0) + 1);
    if (it.status !== "available" || it.delivered_at != null || it.sold_order_item_id != null)
      soldBy.set(pid, (soldBy.get(pid) ?? 0) + 1);
  }
  return (prods.data ?? []).map((p) => {
    const counts: DeletionCounts = {
      orders: ordersBy.get(p.id) ?? 0,
      deliveries: delBy.get(p.id) ?? 0,
      reservations: resvBy.get(p.id) ?? 0,
      soldUnits: soldBy.get(p.id) ?? 0,
      orderMovements: orderMovesBy.get(p.id) ?? 0,
      units: unitsBy.get(p.id) ?? 0,
      batches: batchesBy.get(p.id) ?? 0,
      movements: movesBy.get(p.id) ?? 0,
      images: imagesBy.get(p.id) ?? 0,
      favorites: favsBy.get(p.id) ?? 0,
      couponRules: couponsBy.get(p.id) ?? 0,
      formats: formatsBy.get(p.id) ?? 0,
      activeReservations: activeResvBy.get(p.id) ?? 0,
      pendingDeliveries: pendingDelBy.get(p.id) ?? 0,
      realOrders: realOrdersBy.get(p.id)?.size ?? 0,
    };
    const { status, reasons } = classifyDeletion(counts);
    return {
      id: p.id as number,
      name: p.name as string,
      stock: (p.stock as number) ?? 0,
      counts,
      status,
      reasons,
      cascades: cascadedLabels(counts),
      dependents: dependentLabels(counts),
    };
  });
}

export const previewBulkDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idsSchema.parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    return { items: await deletionImpact(db, data.ids) };
  });

export type ProductDeleteOutcome =
  | "deleted"
  | "deleted_with_dependents"
  | "deleted_with_history"
  | "needs_dependents_confirm"
  | "needs_history_confirm"
  | "archive_only"
  | "error";

/**
 * Exclui produtos respeitando a preservação de histórico:
 * - sem vínculos → exclusão definitiva (imagens/favoritos/cupons/formato caem por CASCADE do banco, listados na prévia);
 * - com lotes/unidades sem histórico → só remove junto quando removeDependents=true (confirmação explícita na tela);
 * - com histórico encerrado (pedidos, reservas, vendas, entregas) → só exclui com confirmHistory=true (decisão do dono):
 *   entregas perdem o vínculo com a unidade (mantêm a cópia), pedidos ficam com product_id nulo (nome e valores preservados);
 * - com reserva ativa ou entrega pendente → NUNCA exclui; retorna "archive_only".
 * O impacto é recalculado no servidor na hora da execução — nunca confia na prévia do cliente.
 */
export const bulkDeleteProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    idsSchema
      .extend({
        removeDependents: z.boolean().default(false),
        confirmHistory: z.boolean().default(false),
        reason: z.string().trim().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const items = await deletionImpact(db, data.ids);
    const results: { id: number; name: string; outcome: ProductDeleteOutcome; detail: string }[] =
      [];
    for (const item of items) {
      if (item.status === "archive_only") {
        results.push({
          id: item.id,
          name: item.name,
          outcome: "archive_only",
          detail: `Não excluído: ${item.reasons.join("; ")}. Aguarde concluir ou cancelar antes de apagar.`,
        });
        continue;
      }
      if (item.status === "history" && !data.confirmHistory) {
        results.push({
          id: item.id,
          name: item.name,
          outcome: "needs_history_confirm",
          detail: `Não excluído: confirme que deseja apagar mesmo com histórico (${item.reasons.join("; ")}).`,
        });
        continue;
      }
      if (item.status === "dependents" && !data.removeDependents) {
        results.push({
          id: item.id,
          name: item.name,
          outcome: "needs_dependents_confirm",
          detail: `Não excluído: remoção dos dependentes (${item.dependents.join(", ")}) não foi confirmada.`,
        });
        continue;
      }
      try {
        const { data: photoProduct, error: photoError } = await db
          .from("products")
          .select("gallery")
          .eq("id", item.id)
          .maybeSingle();
        const { data: photoRows, error: rowsError } = await db
          .from("product_images")
          .select("url")
          .eq("product_id", item.id);
        if (photoError || rowsError || !photoProduct)
          throw new Error("Não foi possível conferir as fotos antes de excluir.");
        const { revokeRemovedProductImages } =
          await import("@/lib/product-image-revocation.server");
        await revokeRemovedProductImages(
          db,
          item.id,
          [
            ...(Array.isArray(photoProduct.gallery) ? photoProduct.gallery : []),
            ...(photoRows ?? []).map((row) => row.url),
          ],
          [],
          process.env["SUPABASE_URL"] ?? "",
        );
        if (item.status === "history") {
          const { data: units, error: uErr } = await db
            .from("inventory_items")
            .select("id")
            .eq("product_id", item.id);
          if (uErr) throw new Error(uErr.message);
          const unitIds = (units ?? []).map((u) => u.id as string);
          for (let i = 0; i < unitIds.length; i += 200) {
            const part = unitIds.slice(i, i + 200);
            const { error: dErr } = await db
              .from("order_item_deliveries")
              .update({ inventory_item_id: null } as never)
              .in("inventory_item_id", part);
            if (dErr)
              throw new Error(
                "Não foi possível desligar as entregas das unidades; nada foi apagado.",
              );
            const { error: rErr } = await db
              .from("inventory_reservations")
              .delete()
              .in("inventory_item_id", part);
            if (rErr) throw new Error(rErr.message);
          }
          const { error: mErr } = await db
            .from("inventory_movements")
            .delete()
            .eq("product_id", item.id);
          if (mErr) throw new Error(mErr.message);
          const { error: iErr } = await db
            .from("inventory_items")
            .delete()
            .eq("product_id", item.id);
          if (iErr) throw new Error(iErr.message);
          const { error: bErr } = await db
            .from("inventory_batches")
            .delete()
            .eq("product_id", item.id);
          if (bErr) throw new Error(bErr.message);
        }
        if (item.status === "dependents") {
          const { error: mErr } = await db
            .from("inventory_movements")
            .delete()
            .eq("product_id", item.id)
            .is("order_id", null);
          if (mErr) throw new Error(mErr.message);
          const { error: iErr } = await db
            .from("inventory_items")
            .delete()
            .eq("product_id", item.id);
          if (iErr) throw new Error(iErr.message);
          const { error: bErr } = await db
            .from("inventory_batches")
            .delete()
            .eq("product_id", item.id);
          if (bErr) throw new Error(bErr.message);
        }
        const { error } = await db.from("products").delete().eq("id", item.id);
        if (error) throw new Error(error.message);
        const outcome: ProductDeleteOutcome =
          item.status === "history"
            ? "deleted_with_history"
            : item.status === "dependents"
              ? "deleted_with_dependents"
              : "deleted";
        // Auditoria sem conteúdo sensível: identificação do produto e contagens, nunca dados de unidades.
        await audit(
          db,
          context.userId,
          "product.delete",
          "product",
          String(item.id),
          {
            name: item.name,
            stock: item.stock,
            dependents: item.dependents,
            cascades: item.cascades,
            history: item.status === "history" ? item.reasons : [],
            counts: item.counts,
          },
          { outcome },
          data.reason,
        );
        results.push({
          id: item.id,
          name: item.name,
          outcome,
          detail:
            outcome === "deleted_with_history"
              ? "Excluído com histórico; pedidos e Financeiro preservados."
              : outcome === "deleted_with_dependents"
                ? `Excluído junto com ${item.dependents.join(", ")}.`
                : "Excluído definitivamente.",
        });
      } catch (e) {
        results.push({
          id: item.id,
          name: item.name,
          outcome: "error",
          detail: `Falha ao excluir: ${(e as Error).message}`,
        });
      }
    }
    for (const id of data.ids.filter((id) => !items.some((i) => i.id === id))) {
      results.push({
        id,
        name: `#${id}`,
        outcome: "error",
        detail: "Produto não encontrado (já excluído?).",
      });
    }
    return { results };
  });

/* ---------------- Categorias ---------------- */

export const listCategoriesAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "catalog:read");
    const [{ data: categories, error }, { data: products }] = await Promise.all([
      db.from("product_categories").select("*").order("sort_order").order("name"),
      db.from("products").select("category_id,category,visible").limit(5000),
    ]);
    if (error) throw new Error("Não foi possível carregar as categorias.");
    return (categories ?? []).map((c) => {
      const mine = (products ?? []).filter(
        (p) => p.category_id === c.id || (!p.category_id && p.category === c.slug),
      );
      return {
        ...c,
        productCount: mine.length,
        visibleCount: mine.filter((p) => (p as { visible?: boolean }).visible !== false).length,
      };
    });
  });

export const saveCategoryFull = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(2).max(80),
        slug: z
          .string()
          .trim()
          .min(2)
          .max(80)
          .regex(/^[a-z0-9-]+$/, "Endereço: use letras minúsculas, números e hífen."),
        description: z.string().trim().max(400).default(""),
        iconKey: z.string().trim().max(40).default(""),
        sortOrder: z.number().int().min(0).max(100000),
        visible: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const row = {
      name: data.name,
      slug: data.slug,
      description: data.description || null,
      icon_key: data.iconKey || null,
      sort_order: data.sortOrder,
      visible: data.visible,
      updated_at: new Date().toISOString(),
    };
    const before = data.id
      ? (await db.from("product_categories").select("*").eq("id", data.id).maybeSingle()).data
      : null;
    const q = data.id
      ? await db
          .from("product_categories")
          .update(row as never)
          .eq("id", data.id)
          .select()
          .maybeSingle()
      : await db
          .from("product_categories")
          .insert({ ...row, active: true } as never)
          .select()
          .maybeSingle();
    if (q.error)
      throw new Error(
        q.error.message.includes("duplicate")
          ? "Já existe uma categoria com esse endereço."
          : q.error.message,
      );
    await audit(
      db,
      context.userId,
      data.id ? "category.update" : "category.create",
      "category",
      String(q.data?.id ?? ""),
      before,
      q.data,
    );
    return { id: q.data?.id as string };
  });

export const setCategoryVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), visible: z.boolean() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: before } = await db
      .from("product_categories")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await db
      .from("product_categories")
      .update({ visible: data.visible, updated_at: new Date().toISOString() } as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      data.visible ? "category.show" : "category.hide",
      "category",
      data.id,
      before,
      { visible: data.visible },
    );
    return { ok: true };
  });

/* ---------------- CMS: banners da Home ---------------- */

const bannerSchema = z
  .object({
    id: z.string().uuid().optional(),
    eyebrow: z.string().trim().min(2).max(80),
    title: z.string().trim().min(2).max(140),
    description: z.string().trim().max(400).default(""),
    ctaLabel: z.string().trim().min(2).max(60),
    destination: z.string().trim().max(200).default("/loja"),
    sortOrder: z.number().int().min(0).max(999).default(0),
    active: z.boolean().default(true),
    startsAt: z.string().datetime().nullish(),
    endsAt: z.string().datetime().nullish(),
  })
  .superRefine((value, ctx) => {
    if (value.startsAt && value.endsAt && new Date(value.endsAt) <= new Date(value.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "O fim da exibição deve ser depois do início.",
      });
    }
  });

export const listBanners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "cms:read");
    const { data, error } = await db.from("promotional_banners").select("*").order("sort_order");
    if (error) throw new Error("Não foi possível carregar os banners.");
    return data ?? [];
  });

export const saveBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => bannerSchema.parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "cms:write");
    const row = {
      eyebrow: data.eyebrow,
      title: data.title,
      description: data.description,
      cta_label: data.ctaLabel,
      destination: data.destination,
      sort_order: data.sortOrder,
      active: data.active,
      starts_at: data.startsAt ?? null,
      ends_at: data.endsAt ?? null,
      updated_at: new Date().toISOString(),
    };
    const q = data.id
      ? await db.from("promotional_banners").update(row).eq("id", data.id).select().maybeSingle()
      : await db.from("promotional_banners").insert(row).select().maybeSingle();
    if (q.error) throw new Error(q.error.message);
    await audit(
      db,
      context.userId,
      data.id ? "banner.update" : "banner.create",
      "banner",
      String(q.data?.id ?? ""),
      null,
      q.data,
    );
    return { id: q.data?.id as string };
  });

export const deleteBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().max(300).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "cms:write");
    const { data: before } = await db
      .from("promotional_banners")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await db.from("promotional_banners").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "banner.delete", "banner", data.id, before, null, data.reason);
    return { ok: true };
  });

export const deleteCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().max(300).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: before } = await db
      .from("product_categories")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await db.from("product_categories").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      "category.delete",
      "category",
      data.id,
      before,
      null,
      data.reason,
    );
    return { ok: true };
  });

/**
 * Foto do produto enviada do computador: grava no armazenamento privado "product-images" pelo servidor
 * (só quem tem catalog:write). Remover da galeria revoga o objeto e seus links antigos.
 */
const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export const uploadProductImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        base64: z.string().min(10).max(6_000_000),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const bin = atob(data.base64);
    if (bin.length > 4 * 1024 * 1024) throw new Error("A imagem passa de 4 MB.");
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const path = `products/${crypto.randomUUID()}.${IMAGE_TYPES[data.contentType]}`;
    const { error } = await db.storage
      .from("product-images")
      .upload(path, bytes, { contentType: data.contentType, cacheControl: "0", upsert: false });
    if (error) throw new Error("Não foi possível enviar a imagem.");
    const { data: signed, error: e2 } = await db.storage
      .from("product-images")
      .createSignedUrl(path, 60 * 60 * 24 * 365 * 20);
    if (e2 || !signed?.signedUrl)
      throw new Error("A imagem foi enviada, mas o link não foi gerado.");
    await audit(db, context.userId, "catalog.image.upload", "product_image", path, null, {
      path,
      bytes: bytes.length,
    });
    return { url: signed.signedUrl };
  });
