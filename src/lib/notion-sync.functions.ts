import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireContentAdmin } from "@/lib/section-visibility.functions";
import { requestIp } from "@/lib/request-ip";
import { unwrapList, unwrapMaybe } from "@/lib/admin-read";
import { notionBmSaleMode } from "@/lib/notion-bm-eligibility";

/** Estado da conexão, última sincronização, resumo e conflitos — somente Admin. */
export const getNotionSyncStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await requireContentAdmin(context);
    const [settingsResult, runsResult, conflictsResult, linkedResult, pendingResult] =
      await Promise.all([
        db.from("site_settings").select("value").eq("key", "notion_sync").maybeSingle(),
        db.from("notion_sync_runs").select("*").order("started_at", { ascending: false }).limit(10),
        db
          .from("notion_sync_conflicts")
          .select("*")
          .eq("resolved", false)
          .order("created_at", { ascending: false })
          .limit(50),
        db
          .from("bm_stock")
          .select("id", { count: "exact", head: true })
          .not("notion_page_id", "is", null),
        // Área de espera: tudo que veio do Notion, separado dos produtos da loja.
        db
          .from("notion_sync_items")
          .select(
            "id, title, category, price_cents, info, available, moved_bm_stock_id, last_synced_at, sold_at, missing_since",
          )
          .order("last_synced_at", { ascending: false })
          .limit(1000),
      ]);
    const settings = unwrapMaybe(settingsResult, "as configurações da sincronização");
    const runs = unwrapList(runsResult, "o histórico da sincronização");
    const conflicts = unwrapList(conflictsResult, "os conflitos do Notion");
    const pending = unwrapList(pendingResult, "os produtos sincronizados");
    if (linkedResult.error)
      throw new Error("Não foi possível carregar os produtos vinculados ao Notion.");
    const syncSettings = (settings?.value ?? {}) as {
      paused?: boolean;
      last_success_at?: string | null;
    };
    return {
      paused: syncSettings.paused === true,
      connectionMode: process.env["NOTION_DIRECT_API_KEY"]?.trim()
        ? ("direct" as const)
        : process.env["LOVABLE_API_KEY"]?.trim() && process.env["NOTION_API_KEY"]?.trim()
          ? ("gateway" as const)
          : ("missing" as const),
      automaticEnabled: process.env["NOTION_SYNC_AUTO_ENABLED"] === "true",
      stockWriteEnabled: process.env["NOTION_STOCK_WRITE_ENABLED"] === "true",
      lastSuccessAt: syncSettings.last_success_at ?? null,
      runs: runs ?? [],
      conflicts: conflicts ?? [],
      linkedCount: linkedResult.count ?? 0,
      pendingReview: pending ?? [],
    };
  });

/** Move um item da área de sincronização para os produtos da loja (decisão da equipe). */
export const moveNotionItemToProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    if (process.env["NOTION_STOCK_WRITE_ENABLED"] !== "true") {
      throw new Error("A publicacao de BMs esta bloqueada no modo de revisao desta copia.");
    }
    const { data: item, error: readError } = await db
      .from("notion_sync_items")
      .select(
        "id, notion_page_id, title, category, price_cents, info, available, moved_bm_stock_id, sold_at, missing_since",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!item) throw new Error("Item não encontrado.");
    const { notionBmReviewReasons } = await import("@/lib/notion-bm-eligibility");
    const reviewReasons = notionBmReviewReasons(item);
    if (reviewReasons.length)
      throw new Error(`Este item precisa de análise: ${reviewReasons.join(" ")}`);
    if (item.moved_bm_stock_id) throw new Error("Este item já foi movido para os produtos.");
    if ((item as { sold_at?: string | null }).sold_at)
      throw new Error("Este item está vendido no Notion e não pode ser movido.");
    if ((item as { missing_since?: string | null }).missing_since)
      throw new Error(
        "Este item não apareceu na última leitura do Notion; confira antes de mover.",
      );
    if (!item.available)
      throw new Error("Este item está indisponível no Notion e não pode ser movido.");
    if (item.price_cents === null)
      throw new Error(
        "Este item está sem preço no Notion (campo Valor vazio). Preencha lá antes de mover.",
      );
    // Se a BM já existe na loja com este vínculo do Notion (sincronização antiga),
    // apenas religa o item da área de espera a ela, sem criar duplicata.
    const { data: existing } = await db
      .from("bm_stock")
      .select("id, title")
      .eq("notion_page_id", item.notion_page_id)
      .maybeSingle();
    if (existing) {
      await db
        .from("notion_sync_items")
        .update({
          moved_bm_stock_id: existing.id,
          moved_at: new Date().toISOString(),
          moved_by: context.userId,
        })
        .eq("id", item.id);
      await db.from("admin_audit_log").insert({
        ip: await requestIp(),
        actor_user_id: context.userId,
        action: "notion_sync.move_to_products",
        entity_type: "bm_stock",
        entity_id: existing.id,
        before_data: null,
        after_data: {
          title: item.title,
          price_cents: item.price_cents,
          notion_page_id: item.notion_page_id,
          relinked: true,
        },
        reason: `Item do Notion religado ao produto já existente: ${item.title}`,
      });
      return { ok: true, relinked: true };
    }
    const { slugify } = await import("@/lib/notion-sync.server");
    const { data: created, error } = await db
      .from("bm_stock")
      .insert({
        title: item.title,
        slug: slugify(item.title, item.notion_page_id),
        category: item.category,
        price_cents: item.price_cents,
        info: item.info ?? "",
        status: "published",
        visible: true,
        asset_type: "meta_ads",
        sale_mode: notionBmSaleMode(item),
        notion_page_id: item.notion_page_id,
        notion_synced_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await db
      .from("notion_sync_items")
      .update({
        moved_bm_stock_id: created.id,
        moved_at: new Date().toISOString(),
        moved_by: context.userId,
      })
      .eq("id", item.id);
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "notion_sync.move_to_products",
      entity_type: "bm_stock",
      entity_id: created.id,
      before_data: null,
      after_data: {
        title: item.title,
        price_cents: item.price_cents,
        notion_page_id: item.notion_page_id,
      },
      reason: `Item do Notion movido para os produtos: ${item.title}`,
    });
    return { ok: true };
  });

/** "Sincronizar agora" — botão do Admin. */
export const runNotionSyncNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await requireContentAdmin(context);
    const { runNotionSync } = await import("@/lib/notion-sync.server");
    const result = await runNotionSync(db, "manual", context.userId);
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "notion_sync.run",
      entity_type: "notion_sync",
      entity_id: "bm_stock",
      before_data: null,
      after_data: result,
      reason: "Sincronização manual Notion → BMs",
    });
    return result;
  });

/** Pausar/retomar a sincronização automática. */
export const setNotionSyncPaused = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ paused: z.boolean() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { data: settings } = await db
      .from("site_settings")
      .select("value")
      .eq("key", "notion_sync")
      .maybeSingle();
    const value = { ...((settings?.value ?? {}) as Record<string, unknown>), paused: data.paused };
    const { error } = await db.from("site_settings").update({ value }).eq("key", "notion_sync");
    if (error) throw new Error(error.message);
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "notion_sync.pause",
      entity_type: "notion_sync",
      entity_id: "bm_stock",
      before_data: settings?.value ?? null,
      after_data: value,
      reason: data.paused ? "Sincronização Notion pausada" : "Sincronização Notion retomada",
    });
    return { ok: true, paused: data.paused };
  });

/** Marcar conflito como revisado. */
export const resolveNotionConflict = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { error } = await db
      .from("notion_sync_conflicts")
      .update({
        resolved: true,
        resolved_by: context.userId,
        resolved_at: new Date().toISOString(),
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

async function requireSuperAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("is_super_admin", {
    _user_id: context.userId,
  });
  if (error) throw new Error("Não foi possível verificar sua permissão. Tente novamente.");
  if (!data) throw new Error("Apenas Super Admin pode configurar o webhook do Notion.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Estado do webhook. O token pendente só é exibido ao Super Admin para colar no Notion. */
export const getNotionWebhookState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await requireSuperAdmin(context);
    const { data, error } = await db
      .from("site_settings")
      .select("value")
      .eq("key", "notion_webhook")
      .maybeSingle();
    if (error) throw new Error("Não foi possível carregar a conexão Notion.");
    const v = (data?.value ?? {}) as any;
    return {
      active: !!v.active_token,
      activatedAt: v.activated_at ?? null,
      // Legacy unsigned pending tokens are untrusted and must never be activated.
      pendingToken:
        !v.active_token && v.pending_verified === true ? (v.pending_token ?? null) : null,
      pendingReceivedAt: v.pending_received_at ?? null,
      lastEventAt: v.last_event_at ?? null,
    };
  });

/** Autoriza uma única verificação por 15 minutos; não modifica conexão ativa. */
export const prepareNotionWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await requireSuperAdmin(context);
    const { data, error } = await db
      .from("site_settings")
      .select("value")
      .eq("key", "notion_webhook")
      .maybeSingle();
    if (error) throw new Error("Não foi possível carregar a conexão Notion.");
    const v = (data?.value ?? {}) as Record<string, unknown>;
    if (v["active_token"]) throw new Error("Webhook já configurado.");
    const { randomBytes, createHash } = await import("node:crypto");
    const nonce = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const value = {
      ...v,
      pending_token: null,
      pending_verified: false,
      setup_nonce_hash: createHash("sha256").update(nonce).digest("hex"),
      setup_expires_at: expiresAt,
    };
    const result = await db.from("site_settings").upsert({
      key: "notion_webhook",
      label: "Webhook do Notion",
      value: value as never,
      is_public: false,
      updated_by: context.userId,
    });
    if (result.error) throw new Error("Não foi possível preparar a verificação.");
    await db.from("admin_audit_log").insert({
      actor_user_id: context.userId,
      action: "notion_webhook.prepare",
      entity_type: "notion_webhook",
      entity_id: "notion",
      after_data: { expires_at: expiresAt },
      ip: await requestIp(),
    });
    return { setupQuery: `?setup=${nonce}`, expiresAt };
  });

/** Somente token recebido com autorização temporária pode ser ativado. */
export const activateNotionWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        token: z
          .string()
          .trim()
          .min(16)
          .max(200)
          .regex(/^[A-Za-z0-9_-]+$/),
      })
      .parse(d),
  )
  .handler(async ({ context, data: input }) => {
    const db = await requireSuperAdmin(context);
    const { data, error: readError } = await db
      .from("site_settings")
      .select("value")
      .eq("key", "notion_webhook")
      .maybeSingle();
    if (readError) throw new Error("Não foi possível carregar a conexão Notion.");
    const v = (data?.value ?? {}) as any;
    if (v.active_token)
      throw new Error("Webhook já configurado; o token ativo não será substituído.");
    if (v.pending_verified !== true || !v.pending_token || input.token !== v.pending_token)
      throw new Error("Token não verificado; prepare uma nova conexão no painel.");
    const value = {
      ...v,
      active_token: input.token,
      pending_token: null,
      pending_received_at: null,
      activated_at: new Date().toISOString(),
    };
    const { error } = await db.from("site_settings").upsert({
      key: "notion_webhook",
      label: "Webhook do Notion",
      value,
      is_public: false,
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "notion_webhook.activate",
      entity_type: "notion_webhook",
      entity_id: "notion",
      before_data: null,
      after_data: { activated_at: value.activated_at },
      reason: "Ativação do webhook do Notion",
    });
    return { ok: true };
  });
