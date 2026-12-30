import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import {
  belongsInSpendStore,
  effectivePriceCents,
  enrichBmItem,
  hasSpendData,
  slugify,
  type BmStockItem,
} from "@/lib/bm-stock";

type Db = Awaited<ReturnType<typeof admin>>;

const SAFE_COLUMNS =
  "id,slug,title,category,asset_type,year,verified,tier,price_cents,promo_price_cents,promo_ends_at,offer_of_day,status,sale_mode,info,details,visible,sort_order";

/** Loja BMs com Gastos: só BMs com gastos (vindas do Notion ou com gasto informado), nunca ativos da loja normal. */
function forSpendStore(rows: unknown[]): BmStockItem[] {
  return (
    (rows as Array<BmStockItem & { notion_page_id?: string | null }>)
      .map(({ notion_page_id, ...r }) => ({
        linked: !!notion_page_id,
        item: enrichBmItem(r as BmStockItem),
      }))
      // Só BMs (Meta Ads). Tudo que vem do Notion entra, inclusive "sem gastos" (regra da dona).
      // Gasto ausente/descrição vazia = desconhecido (entra como "dados pendentes"), nunca zero.
      .filter(({ linked, item }) => belongsInSpendStore(item, linked))
      .map(({ item }) =>
        hasSpendData(item) ? item : { ...item, details: { ...item.details, data_pending: true } },
      )
  );
}

function publicClient() {
  return createClient<Database>(
    process.env["SUPABASE_URL"]!,
    process.env["SUPABASE_PUBLISHABLE_KEY"]!,
    {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    },
  );
}

/** Catálogo público: itens visíveis e publicados, colunas seguras. */
export const getPublicBmStock = createServerFn({ method: "GET" }).handler(
  async (): Promise<BmStockItem[]> => {
    const { data, error } = await publicClient()
      .from("bm_stock")
      .select(`${SAFE_COLUMNS},notion_page_id`)
      .eq("visible", true)
      .eq("status", "published")
      .order("sort_order")
      .order("title");
    if (error) throw new Error("Não foi possível carregar o estoque de BMs.");
    const { pinFirst } = await import("./daily-offers");
    return pinFirst(forSpendStore(data ?? []));
  },
);

/** Produto pelo slug: publicado ou vendido (vendido aparece como indisponível). Rascunho = null. */
export const getPublicBmBySlug = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ data }): Promise<BmStockItem | null> => {
    const { data: row, error } = await publicClient()
      .from("bm_stock")
      .select(`${SAFE_COLUMNS},notion_page_id`)
      .eq("slug", data.slug)
      .eq("visible", true)
      .neq("status", "draft")
      .maybeSingle();
    if (error) throw new Error("Não foi possível carregar este produto.");
    return row ? (forSpendStore([row])[0] ?? null) : null;
  });

const idsSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(50),
  coupon: z.string().trim().max(40).optional(),
});

async function checkItems(ids: string[], couponCode?: string, userId: string | null = null) {
  const unique = [...new Set(ids)];
  const { data: rows, error } = await publicClient()
    .from("bm_stock")
    .select(`${SAFE_COLUMNS},notion_page_id`)
    .in("id", unique);
  if (error) throw new Error("Não foi possível conferir os itens.");
  const items = forSpendStore(rows ?? []);
  const lines = unique.map((id) => {
    const item = items.find((r) => r.id === id);
    const price = item ? effectivePriceCents(item) : null;
    const available = Boolean(
      item &&
      item.status === "published" &&
      item.sale_mode === "ready_delivery" &&
      item.visible &&
      price !== null,
    );
    const reason = !item
      ? "removed"
      : item.status === "sold"
        ? "sold"
        : item.sale_mode === "whatsapp_only"
          ? "whatsapp_only"
          : !available
            ? "unavailable"
            : null;
    return {
      id,
      title: item?.title ?? "Item indisponível",
      slug: item?.slug ?? null,
      priceCents: price ?? 0,
      listCents: item?.price_cents ?? null,
      available,
      reason,
    };
  });
  const subtotalCents = lines.filter((l) => l.available).reduce((s, l) => s + l.priceCents, 0);
  let coupon: import("./bm-coupon").BmCouponResult | null = null;
  const code = (couponCode ?? "").trim().toUpperCase();
  if (code) {
    const { applyBmCoupon } = await import("./bm-coupon");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: c } = await supabaseAdmin
      .from("coupons")
      .select(
        "code,active,discount_kind,discount_value,minimum_order_cents,maximum_discount_cents,eligibility_groups,starts_at,expires_at,restricted_user_id",
      )
      .ilike("code", code)
      .maybeSingle();
    const { couponAllowed } = await import("./daily-offers");
    const eligibleCents = lines
      .filter((l) => l.available && couponAllowed(l.id))
      .reduce((s, l) => s + l.priceCents, 0);
    coupon =
      eligibleCents > 0
        ? applyBmCoupon(c as never, eligibleCents, userId)
        : {
            ok: false,
            reason: "Cupom não vale para este item: ele já está com o desconto máximo.",
          };
  }
  const discountCents = coupon?.ok ? coupon.discountCents : 0;
  return {
    lines,
    subtotalCents,
    coupon,
    discountCents,
    totalCents: subtotalCents - discountCents,
    allAvailable: lines.every((l) => l.available),
    // Ponto de integração: nenhum gateway de pagamento está ligado para BMs ainda.
    paymentReady: false as const,
  };
}

/** Prévia pública do checkout: preço vigente e disponibilidade conferidos no servidor (dados já públicos). */
export const previewBmCheckout = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => idsSchema.parse(d))
  .handler(async ({ data }) => checkItems(data.ids, data.coupon));

/** Conferência final antes do pagamento (exige login). Pagamento ainda não integrado. */
export const prepareBmCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idsSchema.parse(d))
  .handler(async ({ data, context }) => checkItems(data.ids, data.coupon, context.userId));

/* ---------------- Admin ---------------- */

export type AdminBmItem = BmStockItem & { updated_at: string; created_at: string };

export const adminListBmStock = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminBmItem[]> => {
    const db = await admin(context, "catalog:read");
    const { data, error } = await db
      .from("bm_stock")
      .select("*")
      .order("sort_order")
      .order("title")
      .limit(2000);
    if (error) throw new Error("Não foi possível carregar o estoque de BMs.");
    return (data ?? []) as unknown as AdminBmItem[];
  });

const num = z.number().finite().nullable().optional();
const accountSchema = z.object({
  code: z.string().max(20),
  created: z.boolean(),
  active: z.boolean().optional(),
  spend_origin: num,
  spend_brl: num,
  recent_spend_date: z.string().max(40).optional(),
  limit: num,
  unlimited: z.boolean().optional(),
  cycle: z.string().max(40).optional(),
  funding: z.enum(["prepaid", "card", "none", ""]).optional(),
  credit_line: z.boolean().optional(),
  limit_lock: z.boolean().optional(),
  debt: num,
  recent_charge: z.boolean().optional(),
  tax_exempt: z.boolean().optional(),
  verified: z.boolean().optional(),
  balance: num,
  notes: z.string().max(500).optional(),
});
const detailsSchema = z
  .object({
    currency: z.string().max(8).optional(),
    country: z.string().max(40).optional(),
    ran_white: z.boolean().optional(),
    no_restrictions: z.boolean().optional(),
    has_debt: z.boolean().optional(),
    accounts: z.array(accountSchema).max(2500).optional(),
    total_spend: num,
    balance: num,
    cycle: z.string().max(40).optional(),
    niche: z.string().max(80).optional(),
    attributes: z
      .array(z.object({ label: z.string().max(80), value: z.string().max(300) }))
      .max(100)
      .optional(),
  })
  .default({});

const bmSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().max(80).optional(),
  title: z.string().trim().min(2, "Informe o título.").max(200),
  asset_type: z.enum([
    "meta_ads",
    "google_ads",
    "bm_disparo",
    "perfis",
    "paginas",
    "proxys",
    "tiktok_ads",
    "shopify_payments",
  ]),
  year: z.number().int().min(2000).max(2100).nullable().optional(),
  verified: z.boolean().default(false),
  tier: z.number().int().min(1).max(5).nullable().optional(),
  price_cents: z.number().int().min(0).max(100000000).nullable().optional(),
  promo_price_cents: z.number().int().min(0).max(100000000).nullable().optional(),
  promo_ends_at: z.string().datetime({ offset: true }).nullable().optional(),
  offer_of_day: z.boolean().default(false),
  status: z.enum(["draft", "published", "sold"]),
  sale_mode: z.enum(["ready_delivery", "whatsapp_only"], { message: "Escolha o tipo de venda." }),
  info: z.string().max(6000).default(""),
  details: detailsSchema,
  visible: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(100000).default(0),
});

export const saveBmStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => bmSchema.parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    if (
      data.promo_price_cents != null &&
      data.price_cents != null &&
      data.promo_price_cents >= data.price_cents
    ) {
      throw new Error("O preço promocional precisa ser menor que o preço normal.");
    }
    const baseSlug = slugify(data.slug?.trim() || data.title) || "bm";
    let slug = baseSlug;
    for (let i = 0; i < 20; i++) {
      const { data: clash } = await db.from("bm_stock").select("id").eq("slug", slug).maybeSingle();
      if (!clash || clash.id === data.id) break;
      slug = `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;
    }
    const row = {
      slug,
      title: data.title,
      asset_type: data.asset_type,
      year: data.year ?? null,
      verified: data.verified,
      tier: data.tier ?? null,
      price_cents: data.price_cents ?? null,
      promo_price_cents: data.promo_price_cents ?? null,
      promo_ends_at: data.promo_ends_at ?? null,
      offer_of_day: data.offer_of_day,
      status: data.status,
      sale_mode: data.sale_mode,
      info: data.info ?? "",
      details: data.details as never,
      visible: data.visible,
      sort_order: data.sort_order,
      updated_at: new Date().toISOString(),
    };
    if (data.id) {
      const { data: before } = await db
        .from("bm_stock")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      const { data: after, error } = await db
        .from("bm_stock")
        .update(row)
        .eq("id", data.id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      await audit(db, context.userId, "bm_stock.update", data.id, before, after);
      return { id: data.id, slug };
    }
    const { data: after, error } = await db.from("bm_stock").insert(row).select().maybeSingle();
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "bm_stock.create", String(after?.["id"] ?? ""), null, after);
    return { id: String(after?.["id"] ?? ""), slug };
  });

export const deleteBmStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().max(300).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: before } = await db.from("bm_stock").select("*").eq("id", data.id).maybeSingle();
    const { error } = await db.from("bm_stock").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "bm_stock.delete", data.id, before, null, data.reason);
    return { ok: true };
  });

async function audit(
  db: Db,
  actor: string,
  action: string,
  entityId: string,
  before: unknown,
  after: unknown,
  reason?: string,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: "bm_stock",
    entity_id: entityId,
    before_data: (before ?? null) as never,
    after_data: (after ?? null) as never,
    reason: reason ?? null,
  });
}
