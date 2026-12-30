import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import {
  activationId,
  purchaseInput,
  serviceCode,
  settingsInput,
  SMS_PRICE_CENTS,
  type SmsActivation,
  type SmsService,
} from "@/lib/sms-brasil/domain";

import { historyInput, HISTORY_PAGE_SIZE, searchPattern } from "@/lib/sms-brasil/presentation";

type Context = { userId: string; claims: Record<string, unknown>; supabase: any };
const projection =
  "id,service_code,service_name,phone,sms_code,status,price_cents,created_at,received_at,expires_at,environment";
async function privateDb() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
async function smsAdmin(context: Context, permission: string) {
  await active(context);
  const db = await admin(context, permission);
  const roles = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .in("role", ["admin", "super_admin"]);
  if (roles.error || !roles.data?.length) throw new Error("Acesso restrito ao Admin.");
  return db;
}
async function active(context: Context) {
  const { data, error } = await context.supabase
    .from("profiles")
    .select("account_status")
    .eq("user_id", context.userId)
    .maybeSingle();
  if (error || data?.account_status !== "active")
    throw new Error("Sua conta precisa estar ativa para usar SMS.");
}
async function smsAccess(context: Context) {
  await active(context);
  const { data, error } = await (
    await privateDb()
  )
    .from("section_visibility")
    .select("visible")
    .eq("key", "sms")
    .maybeSingle();
  if (error) throw new Error("Não foi possível verificar a disponibilidade do SMS.");
  if (data?.visible === false) {
    const { data: roles, error: roleError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .in("role", ["admin", "super_admin"]);
    if (roleError || !roles?.length) throw new Error("SMS indisponível.");
  }
}
async function limited(scope: string, limit: number, seconds: number) {
  const db = await privateDb();
  const { data, error } = await db.rpc("sms_take_rate_slot", {
    p_scope: scope,
    p_limit: limit,
    p_seconds: seconds,
  });
  if (error || !data) throw new Error("Aguarde alguns instantes antes de tentar novamente.");
  return db;
}
async function audit(
  db: Awaited<ReturnType<typeof privateDb>>,
  actor: string,
  action: string,
  reason: string,
  after: unknown = null,
) {
  const { error } = await db.from("admin_audit_log").insert({
    actor_user_id: actor,
    action: `sms.${action}`,
    entity_type: "sms",
    reason,
    after_data: after as never,
  });
  if (error) throw new Error("Não foi possível registrar a operação administrativa.");
}

export const getSmsCatalog = createServerFn({ method: "GET" }).handler(async () => {
  // Service client stays server-only. Every public field and visibility predicate is explicit.
  const db = await privateDb();
  const visible = await db
    .from("section_visibility")
    .select("visible")
    .eq("key", "sms")
    .maybeSingle();
  if (visible.error) throw new Error("Não foi possível carregar o catálogo SMS.");
  if (visible.data?.visible === false)
    return {
      services: [] as SmsService[],
      state: "unavailable" as const,
      updatedAt: null,
      purchasesEnabled: false,
    };
  const settings = await db
    .from("sms_settings")
    .select("country_verified,catalog_verified")
    .eq("id", true)
    .maybeSingle();
  if (settings.error) throw new Error("Não foi possível validar o catálogo SMS.");
  if (!settings.data?.country_verified || !settings.data.catalog_verified)
    return {
      services: [] as SmsService[],
      state: "unavailable" as const,
      updatedAt: null,
      purchasesEnabled: false,
    };
  const { data, error } = await db
    .from("sms_services")
    .select("code,name,available,price_cents,popular,updated_at")
    .eq("allowed", true)
    .eq("verified", true)
    .eq("country_code", "73")
    .gt("available", 0)
    .gte("updated_at", new Date(Date.now() - 300_000).toISOString())
    .order("name")
    .limit(1000);
  if (error) throw new Error("Não foi possível carregar os serviços SMS.");
  const services: SmsService[] = (data ?? []).map((r) => ({
    code: r.code,
    name: r.name,
    available: r.available,
    priceCents: r.price_cents,
    popular: r.popular,
    updatedAt: r.updated_at,
  }));
  return {
    services,
    state: services.length ? ("available" as const) : ("unavailable" as const),
    updatedAt: services[0]?.updatedAt ?? null,
    purchasesEnabled: false,
  };
});

export const getSmsAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await smsAccess(context);
    const [wallet, favorites, activations, ...counts] = await Promise.all([
      context.supabase
        .from("wallet_ledger")
        .select("real_balance_after_cents")
        .eq("user_id", context.userId)
        .eq("environment", "production")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle(),
      context.supabase.from("sms_favorites").select("service_code").eq("user_id", context.userId),
      context.supabase
        .from("sms_activations")
        .select(projection)
        .eq("user_id", context.userId)
        .eq("environment", "production")
        .order("created_at", { ascending: false })
        .limit(100),
      ...["all", "awaiting", "finished", "cancelled"].map((status) => {
        let q = context.supabase
          .from("sms_activations")
          .select("id", { count: "exact", head: true })
          .eq("user_id", context.userId)
          .eq("environment", "production");
        if (status !== "all") q = q.eq("status", status);
        return q;
      }),
    ]);
    if (wallet.error || favorites.error || activations.error || counts.some((r) => r.error))
      throw new Error("Não foi possível carregar sua conta SMS.");
    return {
      summary: {
        total: counts[0]?.count ?? 0,
        awaiting: counts[1]?.count ?? 0,
        finished: counts[2]?.count ?? 0,
        cancelled: counts[3]?.count ?? 0,
      },
      balanceCents: Number(wallet.data?.real_balance_after_cents ?? 0),
      favorites: (favorites.data ?? []).map((r) => r.service_code),
      activations: (activations.data ?? []) as SmsActivation[],
    };
  });
export const setSmsFavorite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ service: serviceCode, favorite: z.boolean() }).strict().parse(d),
  )
  .handler(async ({ context, data }) => {
    await smsAccess(context);
    await limited(`favorite:${context.userId}`, 20, 60);
    const result = data.favorite
      ? await context.supabase
          .from("sms_favorites")
          .upsert(
            { user_id: context.userId, service_code: data.service },
            { onConflict: "user_id,service_code", ignoreDuplicates: true },
          )
      : await context.supabase
          .from("sms_favorites")
          .delete()
          .eq("user_id", context.userId)
          .eq("service_code", data.service);
    if (result.error) throw new Error("Não foi possível atualizar o favorito.");
    return { favorite: data.favorite };
  });
export const purchaseSms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => purchaseInput.parse(d))
  .handler(async ({ context }) => {
    await smsAccess(context);
    await limited(`purchase:${context.userId}`, 5, 60);
    // There is no configurable bypass: authorization alone cannot turn on an incomplete financial flow.
    throw new Error("Compras de SMS ainda não estão liberadas. Nenhum valor foi descontado.");
  });
export const getSmsActivation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: activationId }).strict().parse(d))
  .handler(async ({ context, data }): Promise<SmsActivation> => {
    await smsAccess(context);
    const { data: row, error } = await context.supabase
      .from("sms_activations")
      .select(projection)
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("environment", "production")
      .maybeSingle();
    if (error || !row) throw new Error("Ativação não encontrada.");
    return row as SmsActivation;
  });
export const getSmsHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => historyInput.parse(d))
  .handler(async ({ context, data }) => {
    await smsAccess(context);
    let query = context.supabase
      .from("sms_activations")
      .select(projection, { count: "exact" })
      .eq("user_id", context.userId)
      .eq("environment", "production");
    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.from) query = query.gte("created_at", `${data.from}T00:00:00Z`);
    if (data.to)
      query = query.lt(
        "created_at",
        new Date(Date.parse(`${data.to}T00:00:00Z`) + 86400000).toISOString(),
      );
    const search = searchPattern(data.search);
    if (search) query = query.or(`service_name.ilike.%${search}%,phone.ilike.%${search}%`);
    const start = data.page * HISTORY_PAGE_SIZE;
    const result = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + HISTORY_PAGE_SIZE - 1);
    if (result.error) throw new Error("Não foi possível carregar o histórico SMS.");
    return {
      activations: (result.data ?? []) as SmsActivation[],
      total: result.count ?? 0,
      page: data.page,
      hasMore: start + HISTORY_PAGE_SIZE < (result.count ?? 0),
    };
  });
export const getSmsReceipt = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: activationId }).strict().parse(d))
  .handler(async ({ context, data }) => {
    await smsAccess(context);
    const owner = await context.supabase
      .from("sms_activations")
      .select("id")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("environment", "production")
      .maybeSingle();
    if (owner.error || !owner.data) throw new Error("Ativação não encontrada.");
    const db = await privateDb();
    const finance = await db
      .from("sms_activation_finance")
      .select("ledger_id,refund_ledger_id")
      .eq("activation_id", owner.data.id)
      .maybeSingle();
    if (finance.error) throw new Error("Não foi possível consultar o comprovante SMS.");
    const ids = [finance.data?.ledger_id, finance.data?.refund_ledger_id].filter(
      (id): id is string => Boolean(id),
    );
    if (!ids.length) return { entries: [], state: "unavailable" as const };
    const ledger = await context.supabase
      .from("wallet_ledger")
      .select("id,real_amount_cents,created_at")
      .in("id", ids)
      .eq("user_id", context.userId)
      .eq("environment", "production");
    if (ledger.error) throw new Error("Não foi possível consultar o comprovante SMS.");
    const entries = (ledger.data ?? []).map((row) => ({
      id: row.id,
      amountCents: row.real_amount_cents,
      createdAt: row.created_at,
      kind: row.id === finance.data?.ledger_id ? ("purchase" as const) : ("refund" as const),
    }));
    return {
      entries,
      state:
        entries.length === new Set(ids).size ? ("available" as const) : ("incomplete" as const),
    };
  });
export const refreshSmsActivation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: activationId }).strict().parse(d))
  .handler(async ({ context, data }) => {
    await smsAccess(context);
    const { data: row, error } = await context.supabase
      .from("sms_activations")
      .select("id")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("environment", "production")
      .maybeSingle();
    if (error || !row) throw new Error("Ativação não encontrada.");
    // Persisted reads work; live transitions require atomic status/event/notification handling.
    throw new Error("Atualização pelo fornecedor ainda não liberada; o histórico foi preservado.");
  });
export const cancelSmsActivation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ id: activationId, confirmed: z.literal(true) })
      .strict()
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await smsAccess(context);
    const owner = await context.supabase
      .from("sms_activations")
      .select("id")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("environment", "production")
      .maybeSingle();
    if (owner.error || !owner.data) throw new Error("Ativação não encontrada.");
    throw new Error(
      "Cancelamento indisponível até confirmação das regras do fornecedor; nenhum estorno foi realizado.",
    );
  });

export const getSmsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => historyInput.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const db = await smsAdmin(context, "finance:read");
    let activationQuery = db
      .from("sms_activations")
      .select("id,user_id,service_code,service_name,status,price_cents,created_at,environment", {
        count: "exact",
      })
      .eq("environment", "production");
    if (data.status !== "all") activationQuery = activationQuery.eq("status", data.status);
    if (data.from) activationQuery = activationQuery.gte("created_at", `${data.from}T00:00:00Z`);
    if (data.to)
      activationQuery = activationQuery.lt(
        "created_at",
        new Date(Date.parse(`${data.to}T00:00:00Z`) + 86400000).toISOString(),
      );
    const search = searchPattern(data.search);
    if (search) {
      if (activationId.safeParse(search).success)
        activationQuery = activationQuery.or(`id.eq.${search},user_id.eq.${search}`);
      else activationQuery = activationQuery.ilike("service_name", `%${search}%`);
    }
    const start = data.page * HISTORY_PAGE_SIZE;
    const [settings, services, activations, events, ...counts] = await Promise.all([
      db.from("sms_settings").select("*").eq("id", true).maybeSingle(),
      db.from("sms_services").select("*").order("name"),
      activationQuery
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, start + HISTORY_PAGE_SIZE - 1),
      db
        .from("sms_events")
        .select("id,kind,description,created_at")
        .order("created_at", { ascending: false })
        .limit(50),
      ...["all", "awaiting", "finished", "cancelled", "expired"].map((status) => {
        let q = db
          .from("sms_activations")
          .select("id", { count: "exact", head: true })
          .eq("environment", "production");
        if (status !== "all") q = q.eq("status", status);
        return q;
      }),
    ]);
    if ([settings, services, activations, events, ...counts].some((r) => r.error))
      throw new Error("Não foi possível carregar a administração SMS.");
    const ids = (activations.data ?? []).map((a) => a.id);
    const finances = ids.length
      ? await db.from("sms_activation_finance").select("*").in("activation_id", ids)
      : { data: [], error: null };
    if (finances.error) throw new Error("Não foi possível carregar o financeiro SMS.");
    return {
      summary: {
        total: counts[0]?.count ?? 0,
        awaiting: counts[1]?.count ?? 0,
        finished: counts[2]?.count ?? 0,
        cancelled: counts[3]?.count ?? 0,
        expired: counts[4]?.count ?? 0,
      },
      settings: settings.data,
      services: services.data ?? [],
      activations: activations.data ?? [],
      finances: finances.data ?? [],
      events: events.data ?? [],
      activationCount: activations.count ?? 0,
      financeCount: finances.data?.length ?? 0,
      page: data.page,
      hasMore: start + HISTORY_PAGE_SIZE < (activations.count ?? 0),
      configured: Boolean(process.env["GRIZZLY_SMS_API_KEY"]),
      purchasesEnabled: false,
      priceCents: SMS_PRICE_CENTS,
    };
  });
export const getSmsDiagnostics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        page: z.number().int().min(0).max(10000).default(0),
        failuresOnly: z.boolean().default(false),
      })
      .strict()
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await smsAdmin(context, "integrations:read");
    const labels: Record<string, string> = {
      "sms.connection": "Consulta de conexão registrada",
      "sms.connection.failed": "Falha na consulta de conexão",
      "sms.settings.requested": "Solicitação de alteração de regras (não comprova aplicação)",
    };
    const start = data.page * HISTORY_PAGE_SIZE;
    const result = await db
      .from("admin_audit_log")
      .select("id,action,created_at", { count: "exact" })
      .eq("entity_type", "sms")
      .in("action", data.failuresOnly ? ["sms.connection.failed"] : Object.keys(labels))
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + HISTORY_PAGE_SIZE - 1);
    if (result.error) throw new Error("Não foi possível consultar os diagnósticos SMS.");
    return {
      entries: (result.data ?? [])
        .filter((row) => Object.hasOwn(labels, row.action))
        .map((row) => ({
          id: row.id,
          label: labels[row.action]!,
          failed: row.action === "sms.connection.failed",
          createdAt: row.created_at,
        })),
      page: data.page,
      total: result.count ?? 0,
      hasMore: start + HISTORY_PAGE_SIZE < (result.count ?? 0),
    };
  });
export const saveSmsSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => settingsInput.parse(d))
  .handler(async ({ context, data }) => {
    const db = await smsAdmin(context, "finance:write");
    const before = await db
      .from("sms_settings")
      .select("max_cost_usd,usd_brl,minimum_margin_cents,allowed_services,catalog_verified")
      .eq("id", true)
      .maybeSingle();
    if (before.error)
      throw new Error("Não foi possível conferir as regras atuais; nenhuma alteração aplicada.");
    await audit(db, context.userId, "settings.requested", data.reason, {
      before: before.data,
      requested: { ...data, priceCents: SMS_PRICE_CENTS },
    });
    const result = await db.from("sms_settings").upsert({
      id: true,
      max_cost_usd: data.maxCostUsd,
      usd_brl: data.usdBrl,
      minimum_margin_cents: data.minimumMarginCents,
      allowed_services: data.allowedServices,
      catalog_verified: false,
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (result.error) throw new Error("Não foi possível salvar as regras SMS.");
    // Single settings row only: catalog_verified=false gates server catalog reads.
    // No bulk changes to services, balances, activations or history.
    return { saved: true };
  });
export const testSmsConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await smsAdmin(context, "integrations:read");
    await limited(`connection:${context.userId}`, 1, 30);
    const { supplierBalance } = await import("@/lib/sms-brasil/grizzly.server");
    try {
      const balanceOriginal = await supplierBalance();
      await audit(
        db,
        context.userId,
        "connection",
        "Consulta somente leitura ao fornecedor; moeda não comprovada pela resposta textual.",
      );
      return { connected: true, balanceOriginal };
    } catch (error) {
      const { safeProviderFailure } = await import("@/lib/sms-brasil/grizzly.server");
      const failure = safeProviderFailure(error);
      await audit(db, context.userId, "connection.failed", failure.message, { kind: failure.kind });
      throw new Error(failure.message);
    }
  });
export const syncSmsCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await smsAdmin(context, "integrations:write");
    // Provider OpenAPI does not define catalog response schemas/currency. Do not invent
    // adapters or partly overwrite the catalog; a reviewed preview/atomic apply is required.
    throw new Error(
      "Sincronização bloqueada: contratos de catálogo e moeda ainda não confirmados. Nenhum serviço foi alterado.",
    );
  });
