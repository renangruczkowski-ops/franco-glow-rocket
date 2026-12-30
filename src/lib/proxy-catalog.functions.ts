import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import {
  diffCatalog,
  extractSupplierOptions,
  mappingPending,
  parsePlans,
  type SupplierOptions,
} from "@/lib/proxybr-catalog";
import { parseKindOptions } from "@/lib/proxy-pricing";

function friendly(e: unknown): string {
  return e instanceof Error ? e.message : "Falha ao consultar o fornecedor.";
}

/** Estado da integração e catálogo espelhado. Apenas leitura; custo só para Admin. */
export const adminGetSupplierCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "catalog:read");
    const [cat, logs, plans, backoff, geo] = await Promise.all([
      db
        .from("proxy_supplier_catalog" as never)
        .select(
          "slug,kind,supplier_name,cost_cents,available,fetched_at,removed_at,supplier_options,detail_fetched_at",
        )
        .order("slug"),
      db
        .from("integration_logs")
        .select("operation,outcome,duration_ms,created_at")
        .eq("provider", "proxybr")
        .order("created_at", { ascending: false })
        .limit(10),
      db
        .from("proxy_plans")
        .select("id,supplier_slug,price_cents,active,is_qa,options")
        .not("supplier_slug", "is", null),
      db
        .from("proxy_supplier_backoff" as never)
        .select("blocked_until")
        .eq("provider", "proxybr")
        .maybeSingle(),
      db
        .from("proxy_supplier_cache" as never)
        .select("fetched_at,expires_at")
        .eq("provider", "proxybr")
        .eq("cache_key", "residential/geo")
        .maybeSingle(),
    ]);
    type Row = {
      slug: string;
      kind: string;
      supplier_name: string;
      cost_cents: number | null;
      available: boolean;
      fetched_at: string;
      removed_at: string | null;
      supplier_options: SupplierOptions | null;
      detail_fetched_at: string | null;
    };
    const rows = (cat.data ?? []) as unknown as Row[];
    const bySlug = new Map(
      (plans.data ?? []).map((p) => [
        String((p as Record<string, unknown>)["supplier_slug"]),
        p as Record<string, unknown>,
      ]),
    );
    const catalog = rows.map((r) => {
      const lp = bySlug.get(r.slug);
      const sup = r.detail_fetched_at ? extractSupplierOptions(r.supplier_options ?? {}) : null;
      const pending = r.removed_at
        ? []
        : mappingPending({
            kind: r.kind,
            supplier: sup,
            detailFetched: Boolean(r.detail_fetched_at),
            linkedPlan: lp
              ? {
                  price_cents: lp["price_cents"] == null ? null : Number(lp["price_cents"]),
                  active: Boolean(lp["active"]),
                  is_qa: Boolean(lp["is_qa"]),
                  options: parseKindOptions(lp["options"]),
                }
              : null,
          });
      return { ...r, supplier_options: sup, pending };
    });
    const until = (backoff.data as { blocked_until: string } | null)?.blocked_until ?? null;
    return {
      configured: Boolean(process.env["PROXYBR_API_TOKEN"]),
      catalog,
      logs: logs.data ?? [],
      blockedUntil: until && new Date(until).getTime() > Date.now() ? until : null,
      geoFetchedAt: (geo.data as { fetched_at: string } | null)?.fetched_at ?? null,
    };
  });

/** Lê GET /plans e atualiza o espelho. Não cria nem ativa planos Franco. */
export const adminSyncSupplierCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "catalog:write");
    const { proxyBrFromEnv } = await import("@/lib/proxybr.server");
    const client = await proxyBrFromEnv();
    let body: unknown;
    try {
      body = await client.plans();
    } catch (e) {
      throw new Error(friendly(e));
    }
    const next = parsePlans(body);
    const { data: prev } = await db
      .from("proxy_supplier_catalog" as never)
      .select("slug,cost_cents,content_hash,removed_at");
    const diff = diffCatalog(
      (prev ?? []) as unknown as {
        slug: string;
        cost_cents: number | null;
        content_hash: string;
        removed_at: string | null;
      }[],
      next,
    );
    const now = new Date().toISOString();
    if (next.length) {
      const { error } = await db.from("proxy_supplier_catalog" as never).upsert(
        next.map((n) => ({
          ...n,
          provider: "proxybr",
          fetched_at: now,
          removed_at: null,
        })) as never,
      );
      if (error) throw new Error("Não foi possível salvar o catálogo.");
    }
    if (diff.removed.length)
      await db
        .from("proxy_supplier_catalog" as never)
        .update({ removed_at: now, available: false } as never)
        .in("slug", diff.removed);
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "proxy_supplier.sync",
      entity_type: "proxy_supplier_catalog",
      entity_id: "proxybr",
      after_data: { total: next.length, ...diff } as never,
    });
    return { total: next.length, diff };
  });

/** Saldo na conta do fornecedor (não é a carteira Franco). */
export const adminGetSupplierBalance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await admin(context, "finance:read");
    const { proxyBrFromEnv } = await import("@/lib/proxybr.server");
    try {
      const body = (await (await proxyBrFromEnv()).balance()) as Record<string, unknown>;
      const d = (body?.["data"] as Record<string, unknown>) ?? body;
      const v = d?.["balance"] ?? d?.["amount"];
      return { balance: typeof v === "number" || typeof v === "string" ? String(v) : null };
    } catch (e) {
      throw new Error(friendly(e));
    }
  });

/** Liga um plano Franco a um slug real do fornecedor (não ativa o plano). */
export const adminLinkPlanToSupplier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ planId: z.string().uuid(), slug: z.string().trim().max(80).nullable() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: before } = await db
      .from("proxy_plans")
      .select("*")
      .eq("id", data.planId)
      .maybeSingle();
    if (!before) throw new Error("Plano não encontrado.");
    let kind = (before as Record<string, unknown>)["product_kind"] as string;
    if (data.slug) {
      const { data: sup } = await db
        .from("proxy_supplier_catalog" as never)
        .select("kind,removed_at")
        .eq("slug", data.slug)
        .maybeSingle();
      const s = sup as { kind: string; removed_at: string | null } | null;
      if (!s || s.removed_at)
        throw new Error("Esse plano não está no catálogo atual do fornecedor.");
      if (s.kind !== "unknown") kind = s.kind;
    }
    const { data: after, error } = await db
      .from("proxy_plans")
      .update({ supplier_slug: data.slug, product_kind: kind } as never)
      .eq("id", data.planId)
      .select("*")
      .single();
    if (error)
      throw new Error(
        error.code === "23505"
          ? "Esse plano do fornecedor já está ligado a outro plano."
          : "Não foi possível ligar o plano.",
      );
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "proxy_plan.link_supplier",
      entity_type: "proxy_plan",
      entity_id: data.planId,
      before_data: before as never,
      after_data: after as never,
    });
    return after;
  });

const DETAIL_TTL_MS = 6 * 60 * 60 * 1000;

/** Lê GET /plans/{slug} dos planos atuais cujo detalhe está vencido (6 h). Para ao atingir o limite; não cria nem ativa planos. */
export const adminSyncSupplierDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ max: z.number().int().min(1).max(40).default(20) }).parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { proxyBrFromEnv, ProxyBrError } = await import("@/lib/proxybr.server");
    const client = await proxyBrFromEnv();
    const { data: rows } = await db
      .from("proxy_supplier_catalog" as never)
      .select("slug,detail_fetched_at")
      .is("removed_at", null)
      .order("detail_fetched_at", { ascending: true, nullsFirst: true });
    const due = ((rows ?? []) as unknown as { slug: string; detail_fetched_at: string | null }[])
      .filter(
        (r) =>
          !r.detail_fetched_at ||
          Date.now() - new Date(r.detail_fetched_at).getTime() > DETAIL_TTL_MS,
      )
      .slice(0, data.max);
    let updated = 0;
    let stoppedFor: number | null = null;
    const failed: string[] = [];
    for (const r of due) {
      try {
        const body = await client.plan(r.slug);
        const { error } = await db
          .from("proxy_supplier_catalog" as never)
          .update({
            detail: body,
            supplier_options: extractSupplierOptions(body),
            detail_fetched_at: new Date().toISOString(),
          } as never)
          .eq("slug", r.slug);
        if (error) failed.push(r.slug);
        else updated++;
      } catch (e) {
        if (e instanceof ProxyBrError && e.code === "rate_limited") {
          stoppedFor = e.retryAfter ?? 60;
          break;
        }
        if (e instanceof ProxyBrError && (e.code === "not_configured" || e.code === "unauthorized"))
          throw new Error(e.message);
        failed.push(r.slug);
      }
    }
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "proxy_supplier.sync_details",
      entity_type: "proxy_supplier_catalog",
      entity_id: "proxybr",
      after_data: {
        updated,
        failed,
        pending: due.length - updated - failed.length,
        stoppedFor,
      } as never,
    });
    return { updated, failed, remaining: due.length - updated - failed.length, stoppedFor };
  });

/** Geografia residencial (GET /residential/geo), guardada 12 h no cache compartilhado. */
export const adminSyncSupplierGeo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await admin(context, "catalog:write");
    const { proxyBrFromEnv, cachedGet } = await import("@/lib/proxybr.server");
    const client = await proxyBrFromEnv();
    try {
      const r = await cachedGet("residential/geo", 12 * 3600, () => client.residentialGeo());
      return {
        cached: r.cached,
        fetched_at: r.fetched_at,
        countries: extractSupplierOptions(r.body).countries.length,
      };
    } catch (e) {
      throw new Error(friendly(e));
    }
  });
