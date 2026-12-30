import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import {
  decideProxyPreview,
  mayPreviewProxy,
  type ProxyPreviewMode,
} from "@/lib/proxy-preview-access";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";
import {
  inapplicableFieldError,
  resolveOrderablePlan,
  type SupplierCatalogRow,
} from "@/lib/proxy-order-guard";
import {
  PROXY_STATUSES,
  PRODUCT_KINDS,
  asKind,
  parseDeviceOptions,
  parseKindOptions,
  parseProtocolOptions,
  proxyRenewalChange,
  quoteKind,
  type KindPlan,
  type ProxyPurpose,
} from "@/lib/proxy-pricing";

// Colunas seguras: custo e SKU do fornecedor nunca saem para o cliente.
const SAFE_PLAN_COLUMNS =
  "id,code,public_name,short_description,description,protocols,locations,min_quantity,max_quantity,cycle_days,price_cents,currency,default_devices,device_options,protocol_options,replacement_policy,featured,is_qa,sort_order,product_kind,options,quantity_step,quick_quantities,allowed_purposes,recommended_purpose";

type PlanRow = Record<string, unknown>;
function toPublicPlan(r: PlanRow): KindPlan {
  return {
    product_kind: asKind(r["product_kind"]),
    options: parseKindOptions(r["options"]),
    id: String(r["id"]),
    code: String(r["code"]),
    public_name: String(r["public_name"]),
    short_description: String(r["short_description"] ?? ""),
    description: String(r["description"] ?? ""),
    protocols: (r["protocols"] as string[]) ?? [],
    locations: (r["locations"] as string[]) ?? [],
    min_quantity: Number(r["min_quantity"]),
    max_quantity: Number(r["max_quantity"]),
    cycle_days: Number(r["cycle_days"]),
    price_cents: r["price_cents"] == null ? null : Number(r["price_cents"]),
    currency: String(r["currency"] ?? "BRL"),
    default_devices: Number(r["default_devices"]),
    device_options: parseDeviceOptions(r["device_options"]),
    protocol_options: parseProtocolOptions(r["protocol_options"]),
    replacement_policy: String(r["replacement_policy"] ?? ""),
    featured: Boolean(r["featured"]),
    is_qa: Boolean(r["is_qa"]),
    quantity_step: Math.max(1, Number(r["quantity_step"] ?? 1)),
    quick_quantities: (r["quick_quantities"] as number[] | null) ?? [1, 5, 10, 25, 50],
    allowed_purposes: (r["allowed_purposes"] as string[] | null) ?? [],
    recommended_purpose: (r["recommended_purpose"] as string | null) ?? null,
  };
}

async function serviceDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function loadCatalog(includeQa: boolean) {
  const db = await serviceDb();
  let plans = db
    .from("proxy_plans")
    .select(SAFE_PLAN_COLUMNS + ",supplier_slug")
    .eq("active", true);
  if (!includeQa) plans = plans.eq("is_qa", false);
  const [p, u] = await Promise.all([
    plans.order("sort_order").order("public_name"),
    db
      .from("proxy_purposes")
      .select("code,label,description")
      .eq("active", true)
      .order("sort_order"),
  ]);
  if (p.error || u.error) throw new Error("Não foi possível carregar os planos de Proxy.");
  const rows = (p.data ?? []) as unknown as PlanRow[];
  const slugs = rows
    .map((r) => r["supplier_slug"])
    .filter((s): s is string => typeof s === "string" && s.length > 0);
  const sup = new Map<string, SupplierCatalogRow>();
  if (slugs.length) {
    const { data: cat } = await db
      .from("proxy_supplier_catalog" as never)
      .select("slug,kind,available,removed_at,supplier_options,detail_fetched_at")
      .in("slug", slugs);
    for (const c of (cat ?? []) as unknown as SupplierCatalogRow[]) sup.set(c.slug, c);
  }
  const visible: KindPlan[] = rows.flatMap((r): KindPlan[] => {
    const plan = toPublicPlan(r);
    const slug = r["supplier_slug"] as string | null;
    // Mesma regra do registro de pedido: o que aparece como contratável é exatamente o que o servidor aceita.
    const res = resolveOrderablePlan(plan, slug, slug ? sup.get(slug) : null);
    if (res.ok) return [{ ...res.plan, unavailable_reason: null }];
    // Plano real indisponível some; plano QA ligado aparece só como indisponível (não selecionável).
    return plan.is_qa ? [{ ...plan, unavailable_reason: res.reason }] : [];
  });
  return { plans: visible, purposes: (u.data ?? []) as ProxyPurpose[], qaMode: includeQa };
}

/** Só contas QA ativas podem ver planos fictícios ou criar pedidos de teste. */
export async function canUseQa(userId: string) {
  const db = await serviceDb();
  const { data: profile, error } = await db
    .from("profiles")
    .select("is_qa_account,account_status")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Não foi possível verificar o acesso à prévia Proxy.");
  return { qa: mayPreviewProxy(profile), blocked: !profile || profile.account_status !== "active" };
}

/** Modo de prévia decidido no servidor (perfil + papéis + permissões do banco). */
async function previewMode(
  userId: string,
  claims: Record<string, unknown>,
): Promise<ProxyPreviewMode> {
  const db = await serviceDb();
  const [{ data: profile, error: profileError }, { data: roleRows, error: rolesError }] =
    await Promise.all([
      db
        .from("profiles")
        .select("is_qa_account,account_status")
        .eq("user_id", userId)
        .maybeSingle(),
      db.from("user_roles").select("role").eq("user_id", userId),
    ]);
  if (profileError || rolesError)
    throw new Error("Não foi possível validar o acesso à prévia Proxy.");
  let roles = (roleRows ?? []).map((r) => r.role as string);
  const aal = typeof claims["aal"] === "string" ? claims["aal"] : "aal1";
  if (ADMIN_MFA_REQUIRED && aal !== "aal2") roles = [];
  const { data: perms, error: permissionsError } = roles.some((role) => role !== "super_admin")
    ? await db
        .from("role_permissions")
        .select("permission")
        .in("role", roles as never)
    : { data: [], error: null };
  if (permissionsError)
    throw new Error("Não foi possível validar a permissão administrativa da prévia Proxy.");
  return decideProxyPreview({
    profile,
    roles,
    permissions: (perms ?? []).map((p) => p.permission as string),
  });
}

/** Catálogo público: só planos ativos e não-QA. */
export const getProxyCatalog = createServerFn({ method: "GET" }).handler(async () => ({
  ...(await loadCatalog(false)),
  previewMode: null as ProxyPreviewMode,
}));

/** Catálogo logado: QA e Admin autorizado veem planos fictícios; só QA registra pedidos. */
export const getMyProxyCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const mode = await previewMode(context.userId, context.claims);
    if (!mode) {
      const access = await canUseQa(context.userId);
      if (access.blocked)
        return { plans: [], purposes: [], qaMode: false, previewMode: null as ProxyPreviewMode };
      return { ...(await loadCatalog(false)), previewMode: null as ProxyPreviewMode };
    }
    return { ...(await loadCatalog(true)), previewMode: mode };
  });

/** Versão do código de acesso servida — permite conferir se o endereço usado está atualizado. */
export const PROXY_ACCESS_BUILD = "2026-09-28.2";

/**
 * Diagnóstico legível da decisão de acesso à Proxy para a SESSÃO ATUAL (sem tokens nem ids completos).
 * Mostrado só no painel Admin e na tela bloqueada de quem tem papel administrativo.
 */
export const getProxyAccessDiagnostic = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const email =
      typeof context.claims["email"] === "string" ? (context.claims["email"] as string) : "";
    const masked = email ? email.replace(/^(.{3}).*(@.*)$/, "$1***$2") : "(sem e-mail)";
    const aal =
      typeof context.claims["aal"] === "string" ? (context.claims["aal"] as string) : "aal1";
    const steps: { label: string; ok: boolean; detail: string }[] = [];
    steps.push({
      label: "Sessão autenticada pelo servidor",
      ok: true,
      detail: `${masked} · id …${context.userId.slice(-4)}`,
    });
    try {
      const db = await serviceDb();
      const [{ data: profile, error: pe }, { data: roleRows, error: re }] = await Promise.all([
        db
          .from("profiles")
          .select("is_qa_account,account_status")
          .eq("user_id", context.userId)
          .maybeSingle(),
        db.from("user_roles").select("role").eq("user_id", context.userId),
      ]);
      steps.push({
        label: "Leitura do perfil",
        ok: !pe && Boolean(profile),
        detail: pe
          ? "falhou"
          : profile
            ? `situação: ${profile.account_status ?? "—"} · QA: ${profile.is_qa_account ? "sim" : "não"}`
            : "perfil não encontrado",
      });
      const roles = (roleRows ?? []).map((r) => r.role as string);
      steps.push({
        label: "Papéis efetivos",
        ok: !re && roles.length > 0,
        detail: re ? "falhou" : roles.length ? roles.join(", ") : "nenhum papel administrativo",
      });
      steps.push({
        label: "Exigência de 2FA",
        ok: !ADMIN_MFA_REQUIRED || aal === "aal2",
        detail: ADMIN_MFA_REQUIRED
          ? `obrigatória · sessão ${aal}`
          : `desligada nesta fase · sessão ${aal}`,
      });
      let mode: ProxyPreviewMode = null;
      let failed = false;
      try {
        mode = await previewMode(context.userId, context.claims);
      } catch {
        failed = true;
      }
      steps.push({
        label: "Decisão da prévia Proxy",
        ok: mode != null,
        detail: failed
          ? "erro ao validar"
          : mode === "admin"
            ? "liberada — prévia administrativa (só visualiza)"
            : mode === "qa"
              ? "liberada — conta QA"
              : "bloqueada",
      });
      return { build: PROXY_ACCESS_BUILD, mode, steps, checkedAt: new Date().toISOString() };
    } catch {
      steps.push({ label: "Leitura no servidor", ok: false, detail: "falhou" });
      return {
        build: PROXY_ACCESS_BUILD,
        mode: null as ProxyPreviewMode,
        steps,
        checkedAt: new Date().toISOString(),
      };
    }
  });

/** Acesso às telas ocultas de demonstração, validado no servidor; não altera visibilidade pública. */
export const getProxyQaAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({ mode: await previewMode(context.userId, context.claims) }));

const optId = z.string().trim().max(80).nullable().optional();
const selectionSchema = z
  .object({
    planCode: z.string().regex(/^[a-z0-9-]{2,40}$/),
    location: z.string().trim().max(60),
    protocol: z.string().trim().max(40),
    purpose: z.string().regex(/^[a-z0-9-]{2,40}$/),
    quantity: z.number().int().min(1).max(10000),
    devices: z.number().int().min(1).max(1000),
    bandwidthMbps: z.number().int().min(1).max(100000).nullable().optional(),
    trafficGb: z.number().int().min(1).max(100000).nullable().optional(),
    countryId: optId,
    periodId: optId,
    operatorId: optId,
    rotationId: optId,
    targetSectionId: optId,
    idempotencyKey: z.string().uuid(),
    acceptedPrice: z.number().int().min(0),
    couponCode: z.string().trim().max(40).optional(),
  })
  .strict(); // chaves desconhecidas são recusadas

/**
 * Registra o pedido de Proxy em modo teste (QA/Admin), com estado "aguardando pagamento".
 * Não debita carteira, não reserva IP e não chama fornecedor — pagamento e provisionamento reais estão pendentes.
 */
export const createProxyOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => selectionSchema.parse(d))
  .handler(async ({ context, data }) => {
    const access = await canUseQa(context.userId);
    if (access.blocked) throw new Error("Sua conta está com restrição. Fale com o suporte.");
    const db = await serviceDb();

    const { data: existing } = await db
      .from("proxy_subscriptions")
      .select("id,number")
      .eq("owner_id", context.userId)
      .eq("idempotency_key", data.idempotencyKey)
      .maybeSingle();
    if (existing) return { id: existing.id, number: existing.number, duplicate: true };

    const { data: row, error } = await db
      .from("proxy_plans")
      .select(SAFE_PLAN_COLUMNS + ",active,supplier_slug,updated_at")
      .eq("code", data.planCode)
      .maybeSingle();
    if (error || !row || !(row as unknown as PlanRow)["active"])
      throw new Error("Plano indisponível.");
    const planRow = row as unknown as PlanRow;
    const basePlan = toPublicPlan(planRow);
    if (basePlan.is_qa && !access.qa) throw new Error("Plano indisponível.");
    const slug = (planRow["supplier_slug"] as string | null) ?? null;
    const readSupplier = async () => {
      if (!slug) return null;
      const { data: c, error: e } = await db
        .from("proxy_supplier_catalog" as never)
        .select("slug,kind,available,removed_at,supplier_options,detail_fetched_at,content_hash")
        .eq("slug", slug)
        .maybeSingle();
      if (e)
        throw new Error("Catálogo do fornecedor indisponível para este plano. Tente mais tarde.");
      return (c as SupplierCatalogRow | null) ?? null;
    };
    const supRow = await readSupplier();
    const resolved = resolveOrderablePlan(basePlan, slug, supRow);
    if (!resolved.ok) throw new Error(resolved.reason);
    const plan = resolved.plan;
    const { data: purpose } = await db
      .from("proxy_purposes")
      .select("code")
      .eq("code", data.purpose)
      .eq("active", true)
      .maybeSingle();
    if (!purpose) throw new Error("Finalidade inválida.");
    if (plan.price_cents == null && plan.product_kind === "datacenter")
      throw new Error("Preço deste plano ainda não definido.");
    // Preço e opções vêm só do servidor; o navegador informa escolhas e o total que viu.
    const fieldError = inapplicableFieldError(plan.product_kind, data);
    if (fieldError) throw new Error(fieldError);
    const quote = quoteKind(plan, data);
    if (!quote.ok) throw new Error(quote.reason);
    const cfg = quote.config;
    let discount = 0;
    let couponCode: string | null = null;
    if (data.couponCode) {
      const { evaluateCoupon } = await import("@/lib/proxy-checkout.server");
      const c = await evaluateCoupon(
        db as never,
        data.couponCode,
        quote.totalCents,
        context.userId,
      );
      if (!c.ok) throw new Error(c.reason);
      discount = c.discountCents;
      couponCode = c.code;
    }
    const finalTotal = quote.totalCents - discount;
    if (finalTotal !== data.acceptedPrice)
      throw new Error("O preço mudou. Revise o resumo antes de confirmar.");

    // Reduz TOCTOU: plano Franco e item do fornecedor não podem ter mudado entre a validação e a gravação.
    const { data: planAgain } = await db
      .from("proxy_plans")
      .select("updated_at,active")
      .eq("id", plan.id)
      .maybeSingle();
    const supAgain = await readSupplier();
    const supChanged =
      slug &&
      (!supAgain ||
        supAgain.detail_fetched_at !== supRow?.detail_fetched_at ||
        supAgain.content_hash !== supRow?.content_hash ||
        supAgain.available !== supRow?.available ||
        supAgain.removed_at !== supRow?.removed_at ||
        supAgain.kind !== supRow?.kind);
    if (
      !planAgain ||
      !planAgain.active ||
      planAgain.updated_at !== planRow["updated_at"] ||
      supChanged
    )
      throw new Error("O plano foi atualizado agora. Revise o resumo antes de confirmar.");

    const { withProxyAdmission } = await import("./proxy-admission.server");
    return withProxyAdmission(db, "order", null, async () => {
      const { data: created, error: insertError } = await db
        .from("proxy_subscriptions")
        .insert({
          owner_id: context.userId,
          plan_id: plan.id,
          plan_snapshot: {
            code: plan.code,
            public_name: plan.public_name,
            product_kind: plan.product_kind,
            cycle_days: quote.cycleDays,
            unit_label: quote.unitLabel,
            lines: quote.lines,
            config: cfg,
          },
          location: String(cfg["location"] ?? cfg["country"] ?? "—"),
          protocol: String(cfg["protocol"] ?? "—"),
          purpose_code: data.purpose,
          quantity: quote.units,
          devices: Number(cfg["devices"] ?? 1),
          unit_price_cents: quote.unitCents,
          subtotal_cents: quote.totalCents,
          discount_cents: discount,
          coupon_code: couponCode,
          total_cents: finalTotal,
          cycle_days: quote.cycleDays,
          status: "awaiting_payment",
          environment: plan.is_qa ? "sandbox" : "production",
          is_qa: plan.is_qa,
          idempotency_key: data.idempotencyKey,
        })
        .select("id,number")
        .single();
      if (insertError) {
        if (insertError.code === "23505") {
          const { data: again } = await db
            .from("proxy_subscriptions")
            .select("id,number")
            .eq("owner_id", context.userId)
            .eq("idempotency_key", data.idempotencyKey)
            .single();
          if (!again) throw new Error("Não foi possível consultar o pedido existente.");
          return { id: again.id, number: again.number, duplicate: true };
        }
        throw new Error("Não foi possível registrar o pedido.");
      }
      await db.from("proxy_subscription_events").insert({
        subscription_id: created.id,
        event_type: "created",
        to_status: "awaiting_payment",
        description: "Pedido registrado. Aguardando pagamento.",
        actor_user_id: context.userId,
      });
      return { id: created.id, number: created.number, duplicate: false };
    });
  });

export const listMyProxySubscriptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("proxy_subscriptions")
      .select(
        "id,number,plan_snapshot,location,protocol,purpose_code,quantity,operational_quantity,devices,unit_price_cents,total_cents,status,cycle_days,cycle_start,cycle_end,auto_renew,customer_note,sync_error,last_sync_at,is_qa,created_at,external_id",
      )
      .eq("owner_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error("Não foi possível carregar suas assinaturas.");
    return (data ?? []).map(({ external_id, ...r }) => ({
      ...r,
      has_supplier: Boolean(external_id),
    }));
  });

export const getMyProxySubscription = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    // RLS garante que só o dono lê; ID alheio devolve null.
    const [{ data: sub }, { data: events }] = await Promise.all([
      context.supabase
        .from("proxy_subscriptions")
        .select(
          "id,number,plan_snapshot,location,protocol,purpose_code,quantity,operational_quantity,devices,unit_price_cents,total_cents,status,cycle_days,cycle_start,cycle_end,auto_renew,auto_renew_accepted_at,auto_renew_terms_version,customer_note,cancel_reason,sync_error,last_sync_at,is_qa,created_at,external_id",
        )
        .eq("id", data.id)
        .maybeSingle(),
      context.supabase
        .from("proxy_subscription_events")
        .select("id,event_type,from_status,to_status,description,created_at")
        .eq("subscription_id", data.id)
        .order("created_at", { ascending: false }),
    ]);
    if (!sub) return null;
    const { external_id, ...rest } = sub as typeof sub & { external_id: string | null };
    return { subscription: { ...rest, has_supplier: Boolean(external_id) }, events: events ?? [] };
  });

const noteSchema = z
  .string()
  .trim()
  .max(200)
  .refine((v) => !/[<>]/.test(v), "Use só texto simples, sem < ou >.");

export const updateMyProxyNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), note: noteSchema }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await serviceDb();
    const { data: updated, error } = await db
      .from("proxy_subscriptions")
      .update({ customer_note: data.note })
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .select("id")
      .maybeSingle();
    if (error || !updated) throw new Error("Assinatura não encontrada.");
    return { ok: true };
  });

export const setMyProxyAutoRenew = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ id: z.string().uuid(), enabled: z.boolean(), acceptTerms: z.boolean().optional() })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await serviceDb();
    const { data: sub, error: readError } = await db
      .from("proxy_subscriptions")
      .select("id,status,auto_renew")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error("Não foi possível verificar a assinatura.");
    if (!sub) throw new Error("Assinatura não encontrada.");
    const decision = proxyRenewalChange(sub.status, sub.auto_renew, data.enabled);
    if (decision === "unavailable")
      throw new Error(
        "Renovação automática em preparação. Não é possível ativá-la antes de validar pagamento e fornecedor.",
      );
    if (decision === "unchanged") return { ok: true };
    // Permite apenas revogar uma marcação antiga; jamais registra novo aceite ou altera o estado da assinatura.
    const { data: updated, error } = await db
      .from("proxy_subscriptions")
      .update({ auto_renew: false })
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .eq("auto_renew", true)
      .select("id")
      .maybeSingle();
    if (error || !updated) throw new Error("Não foi possível desativar a marcação anterior.");
    await db.from("proxy_subscription_events").insert({
      subscription_id: data.id,
      event_type: "auto_renew_off",
      description: "Marcação anterior de renovação desativada pelo cliente.",
      actor_user_id: context.userId,
    });
    return { ok: true };
  });

/* ---------------- Admin ---------------- */

export const adminListProxy = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "catalog:read");
    const [plans, purposes, subs] = await Promise.all([
      db.from("proxy_plans").select("*").order("sort_order"),
      db.from("proxy_purposes").select("*").order("sort_order"),
      db
        .from("proxy_subscriptions")
        .select(
          "id,number,owner_id,plan_snapshot,location,protocol,purpose_code,quantity,total_cents,status,auto_renew,external_id,sync_error,last_sync_at,is_qa,environment,cancel_reason,cycle_start,cycle_end,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(500),
    ]);
    if (plans.error || purposes.error || subs.error)
      throw new Error("Não foi possível carregar o módulo Proxy.");
    const owners = [...new Set((subs.data ?? []).map((s) => s.owner_id))];
    const { data: profiles } = owners.length
      ? await db.from("profiles").select("user_id,email").in("user_id", owners)
      : { data: [] };
    const emailBy = new Map((profiles ?? []).map((p) => [p.user_id, p.email]));
    return {
      plans: plans.data ?? [],
      purposes: purposes.data ?? [],
      subscriptions: (subs.data ?? []).map((s) => ({
        ...s,
        owner_email: emailBy.get(s.owner_id) ?? "",
      })),
    };
  });

const optionList = z
  .array(
    z.object({
      devices: z.number().int().min(1).max(1000),
      price_delta_cents: z.number().int().min(0).max(10_000_000),
    }),
  )
  .max(10);
const protocolList = z
  .array(
    z.object({
      protocol: z.string().trim().min(1).max(40),
      price_delta_cents: z.number().int().min(0).max(10_000_000),
    }),
  )
  .max(10);
const planSchema = z
  .object({
    id: z.string().uuid().optional(),
    code: z.string().regex(/^[a-z0-9-]{2,40}$/, "Código: letras minúsculas, números e hífen."),
    public_name: z.string().trim().min(2).max(80),
    short_description: z.string().trim().max(160),
    description: z.string().trim().max(2000),
    protocols: z.array(z.string().trim().min(1).max(40)).min(1).max(10),
    locations: z.array(z.string().trim().min(1).max(60)).min(1).max(40),
    min_quantity: z.number().int().min(1).max(10000),
    max_quantity: z.number().int().min(1).max(10000),
    cycle_days: z.number().int().min(1).max(366),
    price_cents: z.number().int().min(0).max(100_000_000).nullable(),
    supplier_cost_cents: z.number().int().min(0).max(100_000_000).nullable(),
    supplier_sku: z.string().trim().max(80).nullable(),
    default_devices: z.number().int().min(1).max(1000),
    device_options: optionList,
    protocol_options: protocolList,
    replacement_policy: z.string().trim().max(1000),
    active: z.boolean(),
    featured: z.boolean(),
    sort_order: z.number().int().min(0).max(100000),
    is_qa: z.boolean(),
    product_kind: z.enum(PRODUCT_KINDS as [string, ...string[]]),
    options: z.record(z.string(), z.unknown()).default({}),
    quantity_step: z.number().int().min(1).max(1000).default(1),
    quick_quantities: z
      .array(z.number().int().min(1).max(10000))
      .max(8)
      .default([1, 5, 10, 25, 50]),
    allowed_purposes: z
      .array(z.string().regex(/^[a-z0-9-]{2,40}$/))
      .max(30)
      .default([]),
    recommended_purpose: z
      .string()
      .regex(/^[a-z0-9-]{2,40}$/)
      .nullable()
      .default(null),
    renewal_enabled: z.boolean().default(false),
  })
  .refine((p) => p.max_quantity >= p.min_quantity, "Quantidade máxima menor que a mínima.")
  .refine(
    (p) => !p.active || p.product_kind !== "datacenter" || p.price_cents != null,
    "Defina o preço de venda antes de ativar o plano.",
  );

async function audit(
  db: Awaited<ReturnType<typeof admin>>,
  actor: string,
  action: string,
  entityType: string,
  entityId: string,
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

export const adminSaveProxyPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => planSchema.parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { id, ...rest } = data;
    const fields = { ...rest, options: rest.options as never };
    if (id) {
      const { data: before } = await db.from("proxy_plans").select("*").eq("id", id).maybeSingle();
      if (!before) throw new Error("Plano não encontrado.");
      const { data: after, error } = await db
        .from("proxy_plans")
        .update(fields)
        .eq("id", id)
        .select("*")
        .single();
      if (error)
        throw new Error(
          error.code === "23505"
            ? "Já existe um plano com esse código."
            : "Não foi possível salvar o plano.",
        );
      await audit(db, context.userId, "proxy_plan.update", "proxy_plan", id, before, after);
      return after;
    }
    const { data: after, error } = await db.from("proxy_plans").insert(fields).select("*").single();
    if (error)
      throw new Error(
        error.code === "23505"
          ? "Já existe um plano com esse código."
          : "Não foi possível criar o plano.",
      );
    await audit(db, context.userId, "proxy_plan.create", "proxy_plan", after.id, null, after);
    return after;
  });

export const adminSaveProxyPurpose = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        code: z.string().regex(/^[a-z0-9-]{2,40}$/),
        label: z.string().trim().min(2).max(60),
        description: z.string().trim().max(200),
        active: z.boolean(),
        sort_order: z.number().int().min(0).max(100000),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: before } = await db
      .from("proxy_purposes")
      .select("*")
      .eq("code", data.code)
      .maybeSingle();
    const { data: after, error } = await db
      .from("proxy_purposes")
      .upsert(data)
      .select("*")
      .single();
    if (error) throw new Error("Não foi possível salvar a finalidade.");
    await audit(
      db,
      context.userId,
      before ? "proxy_purpose.update" : "proxy_purpose.create",
      "proxy_purpose",
      data.code,
      before,
      after,
    );
    return after;
  });

/** Mudança manual de estado pela equipe (ex.: cancelar com motivo). Nunca marca "ativa" sem fornecedor. */
export const adminSetProxyStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["cancelled", "provisioning_failed", "awaiting_payment"]),
        reason: z.string().trim().min(5, "Informe o motivo (mínimo 5 caracteres).").max(300),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:write");
    const { data: before } = await db
      .from("proxy_subscriptions")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) throw new Error("Assinatura não encontrada.");
    if (!PROXY_STATUSES.includes(data.status)) throw new Error("Estado inválido.");
    if (before.status === data.status) return { ok: true };
    const { data: after } = await db
      .from("proxy_subscriptions")
      .update({
        status: data.status,
        cancel_reason: data.status === "cancelled" ? data.reason : before.cancel_reason,
        auto_renew: data.status === "cancelled" ? false : before.auto_renew,
      })
      .eq("id", data.id)
      .select("*")
      .single();
    await db.from("proxy_subscription_events").insert({
      subscription_id: data.id,
      event_type: "status_change",
      from_status: before.status,
      to_status: data.status,
      description: data.reason,
      actor_user_id: context.userId,
    });
    await audit(
      db,
      context.userId,
      "proxy_subscription.status",
      "proxy_subscription",
      data.id,
      before,
      after,
      data.reason,
    );
    return { ok: true };
  });
