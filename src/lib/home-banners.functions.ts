import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { requireContentAdmin } from "@/lib/section-visibility.functions";

export type HomeBanner = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  cta_label: string;
  category_slug: string;
  sort_order: number;
  active: boolean;
  image_url: string | null;
};
const COLUMNS = "id,eyebrow,title,body,cta_label,category_slug,sort_order,active,image_url";

/** Leitura pública (visitantes): só banners ativos, via política pública de leitura. */
export const getHomeBanners = createServerFn({ method: "GET" }).handler(
  async (): Promise<HomeBanner[]> => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    const url = process.env["SUPABASE_URL"];
    // Durante reinício do servidor (ex.: atualização de Secrets) as variáveis podem
    // faltar por instantes; os banners são conteúdo auxiliar, então degradamos sem erro 500.
    if (!key || !url) return [];
    const db = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
            h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data, error } = await db
      .from("home_hero_banners")
      .select(COLUMNS)
      .eq("active", true)
      .order("sort_order")
      .limit(8);
    if (error) throw new Error("Não foi possível carregar os banners.");
    return (data ?? []) as HomeBanner[];
  },
);

export const adminListHomeBanners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<HomeBanner[]> => {
    const db = await requireContentAdmin(context);
    const { data, error } = await db.from("home_hero_banners").select(COLUMNS).order("sort_order");
    if (error) throw new Error(error.message);
    return (data ?? []) as HomeBanner[];
  });

const bannerInput = z.object({
  id: z.string().uuid().optional(),
  eyebrow: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().max(300),
  cta_label: z.string().trim().min(1).max(40),
  category_slug: z
    .string()
    .trim()
    .max(60)
    .regex(/^[a-z0-9-]*$/, "Categoria inválida"),
  active: z.boolean(),
  image_url: z
    .string()
    .trim()
    .max(500)
    .regex(/^(\/__l5e\/|https:\/\/)/, "Imagem deve ser uma URL do CDN ou https")
    .nullable()
    .default(null),
});

async function audit(
  db: Awaited<ReturnType<typeof requireContentAdmin>>,
  actor: string,
  action: string,
  id: string,
  before: unknown,
  after: unknown,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: "home_hero_banner",
    entity_id: id,
    before_data: before as never,
    after_data: after as never,
  });
}

export const saveHomeBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => bannerInput.parse(d))
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { id, ...fields } = data;
    if (id) {
      const { data: before } = await db
        .from("home_hero_banners")
        .select(COLUMNS)
        .eq("id", id)
        .maybeSingle();
      if (!before) throw new Error("Banner não encontrado.");
      const { data: after, error } = await db
        .from("home_hero_banners")
        .update({ ...fields, updated_by: context.userId })
        .eq("id", id)
        .select(COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      await audit(db, context.userId, "home_banner.update", id, before, after);
      return { id };
    }
    const { data: last } = await db
      .from("home_hero_banners")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: created, error } = await db
      .from("home_hero_banners")
      .insert({ ...fields, sort_order: (last?.sort_order ?? 0) + 1, updated_by: context.userId })
      .select(COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "home_banner.create", created.id, null, created);
    return { id: created.id };
  });

export const moveHomeBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), direction: z.enum(["up", "down"]) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { data: rows, error } = await db
      .from("home_hero_banners")
      .select("id,sort_order")
      .order("sort_order");
    if (error) throw new Error(error.message);
    const list = rows ?? [];
    const i = list.findIndex((r) => r.id === data.id);
    const j = data.direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return { ok: true };
    const before = list.map((r) => r.id);
    [list[i], list[j]] = [list[j]!, list[i]!];
    for (const [index, row] of list.entries()) {
      await db
        .from("home_hero_banners")
        .update({ sort_order: index + 1, updated_by: context.userId })
        .eq("id", row.id);
    }
    await audit(
      db,
      context.userId,
      "home_banner.reorder",
      data.id,
      { order: before },
      { order: list.map((r) => r.id) },
    );
    return { ok: true };
  });

export const deleteHomeBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { data: before } = await db
      .from("home_hero_banners")
      .select(COLUMNS)
      .eq("id", data.id)
      .maybeSingle();
    if (!before) return { ok: true };
    const { error } = await db.from("home_hero_banners").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "home_banner.delete", data.id, before, null);
    return { ok: true };
  });
