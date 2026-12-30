import { createServerFn } from "@tanstack/react-start";
import { LEDGER_PAGE, ledgerRange } from "@/lib/paged-read";
import { normalizeAdminRecordDefaults } from "@/lib/admin-record-defaults";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { checkRevoke } from "@/lib/role-rules";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";
import { refuseUnsupportedCustomerRevocation } from "@/lib/customer-session-revocation";
import { OFFER_CAROUSEL_KEY, offerCarouselSchema } from "@/lib/offer-carousel";

type Ctx = { userId: string; claims: Record<string, unknown> };

type Cell = string | number | boolean | null | Cell[] | { [key: string]: Cell };
export type AdminRow = Record<string, Cell>;

/** Tabelas administráveis pelo Admin, com permissão e colunas graváveis explícitas. */
const TABLES: Record<
  string,
  { read: string; write: string; pk: string; order: string; ascending?: boolean; columns: string[] }
> = {
  coupons: {
    read: "finance:read",
    write: "finance:write",
    pk: "id",
    order: "code",
    columns: [
      "code",
      "description",
      "discount_kind",
      "discount_value",
      "minimum_order_cents",
      "maximum_discount_cents",
      "max_uses",
      "max_uses_per_user",
      "starts_at",
      "expires_at",
      "active",
    ],
  },
  wallet_bonus_campaigns: {
    read: "finance:read",
    write: "finance:write",
    pk: "id",
    order: "name",
    columns: [
      "name",
      "description",
      "terms",
      "bonus_basis_points",
      "fixed_bonus_cents",
      "minimum_deposit_cents",
      "maximum_bonus_cents",
      "valid_from",
      "valid_until",
      "active",
    ],
  },
  benefit_tiers: {
    read: "finance:read",
    write: "content:write",
    pk: "id",
    order: "sort_order",
    columns: [
      "name",
      "description",
      "threshold_cents",
      "color_token",
      "image_url",
      "sort_order",
      "active",
    ],
  },
  tier_benefits: {
    read: "finance:read",
    write: "content:write",
    pk: "id",
    order: "sort_order",
    columns: [
      "tier_id",
      "name",
      "description",
      "reward_name",
      "discount_basis_points",
      "eligibility_group",
      "sort_order",
      "active",
    ],
  },
  benefit_milestones: {
    read: "finance:read",
    write: "content:write",
    pk: "id",
    order: "sort_order",
    columns: ["name", "reward_description", "threshold_cents", "image_url", "sort_order", "active"],
  },
  promotional_banners: {
    read: "catalog:read",
    write: "content:write",
    pk: "id",
    order: "sort_order",
    columns: [
      "eyebrow",
      "title",
      "description",
      "cta_label",
      "destination",
      "starts_at",
      "ends_at",
      "sort_order",
      "active",
    ],
  },
  partners: {
    read: "catalog:read",
    write: "partners:write",
    pk: "id",
    order: "sort_order",
    columns: [
      "name",
      "slug",
      "status",
      "eyebrow",
      "headline",
      "description",
      "coupon",
      "partner_url",
      "banner_url",
      "logo_url",
      "download_url",
      "trial_url",
      "buy_url",
      "benefits",
      "tutorial_videos",
      "faq",
      "sort_order",
    ],
  },
  suppliers: {
    read: "catalog:read",
    write: "catalog:write",
    pk: "id",
    order: "legal_name",
    columns: ["legal_name", "cnpj", "contact_name", "contact_phone", "status", "notes"],
  },
  supplier_applications: {
    read: "customers:read",
    write: "customers:write",
    pk: "id",
    order: "created_at",
    ascending: false,
    columns: ["status", "review_note"],
  },
  product_categories: {
    read: "catalog:read",
    write: "catalog:write",
    pk: "id",
    order: "sort_order",
    columns: ["name", "slug", "description", "sort_order", "active"],
  },
  customer_menu_items: {
    read: "catalog:read",
    write: "content:write",
    pk: "id",
    order: "sort_order",
    columns: ["label", "route", "icon_key", "sort_order", "active"],
  },
  payment_methods: {
    read: "finance:read",
    write: "finance:write",
    pk: "id",
    order: "sort_order",
    columns: [
      "name",
      "code",
      "enabled",
      "gateway_configured",
      "minimum_cents",
      "maximum_cents",
      "sort_order",
    ],
  },
  api_integrations: {
    read: "security:read",
    write: "security:write",
    pk: "id",
    order: "display_name",
    columns: ["display_name", "provider", "environment", "status", "secret_alias"],
  },
  referrals: {
    read: "finance:read",
    write: "finance:write",
    pk: "id",
    order: "created_at",
    ascending: false,
    columns: ["status"],
  },
  ip_block_rules: {
    read: "security:read",
    write: "security:write",
    pk: "id",
    order: "created_at",
    ascending: false,
    columns: ["cidr", "reason", "active"],
  },
};

export async function admin(context: Ctx, permission: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const aal =
    typeof context.claims["aal"] === "string" ? (context.claims["aal"] as string) : "aal1";
  if (ADMIN_MFA_REQUIRED && aal !== "aal2")
    throw new Error("Verificação em duas etapas obrigatória para esta ação.");
  const denyLog = async (reason: string) =>
    supabaseAdmin.from("security_events").insert({
      user_id: context.userId,
      kind: "admin.denied",
      severity: "warning",
      ip: await requestIp(),
      description: `Ação administrativa recusada (${permission})`,
      metadata: { outcome: "refused", reason, permission },
    } as never);
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  if (error) throw new Error("Não foi possível validar o acesso administrativo.");
  const roles = (roleRows ?? []).map((r) => r.role);
  if (roles.length === 0) {
    await denyLog("no_admin_role");
    throw new Error("Acesso restrito.");
  }
  if (!roles.includes("super_admin")) {
    const { data: perms } = await supabaseAdmin
      .from("role_permissions")
      .select("permission")
      .in("role", roles);
    const allowed = new Set((perms ?? []).map((p) => p.permission));
    if (!allowed.has(permission)) {
      await denyLog("missing_permission");
      throw new Error("Você não tem permissão para esta ação.");
    }
  }
  return supabaseAdmin as unknown as SupabaseClient;
}

async function audit(
  db: SupabaseClient,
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
    before_data: before,
    after_data: after,
    reason: reason ?? null,
  });
}

function spec(table: string) {
  const found = TABLES[table];
  if (!found) throw new Error("Recurso administrativo desconhecido.");
  return found;
}

const valueSchema = z.record(z.string(), z.unknown());

export const listRecords = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ table: z.string() }).parse(d))
  .handler(async ({ context, data }) => {
    const config = spec(data.table);
    const db = await admin(context, config.read);
    const { data: rows, error } = await db
      .from(data.table)
      .select("*")
      .order(config.order, { ascending: config.ascending ?? true })
      .limit(500);
    if (error) throw new Error(error.message);
    return (rows ?? []) as AdminRow[];
  });

export const saveRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ table: z.string(), id: z.string().optional(), values: valueSchema }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const config = spec(data.table);
    const db = await admin(context, config.write);
    const values: Record<string, unknown> = {};
    for (const column of config.columns)
      if (column in data.values)
        values[column] = data.values[column] === "" ? null : data.values[column];
    const row = normalizeAdminRecordDefaults(data.table, values);
    if (Object.keys(row).length === 0) throw new Error("Nenhum campo válido para salvar.");
    if (data.id) {
      const { data: before } = await db
        .from(data.table)
        .select("*")
        .eq(config.pk, data.id)
        .maybeSingle();
      const { data: after, error } = await db
        .from(data.table)
        .update(row)
        .eq(config.pk, data.id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      await audit(db, context.userId, `${data.table}.update`, data.table, data.id, before, after);
      return { id: data.id };
    }
    const { data: after, error } = await db.from(data.table).insert(row).select().maybeSingle();
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      `${data.table}.create`,
      data.table,
      String(after?.[config.pk] ?? ""),
      null,
      after,
    );
    return { id: String(after?.[config.pk] ?? "") };
  });

export const deleteRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ table: z.string(), id: z.string(), reason: z.string().max(300).optional() })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const config = spec(data.table);
    const db = await admin(context, config.write);
    const { data: before } = await db
      .from(data.table)
      .select("*")
      .eq(config.pk, data.id)
      .maybeSingle();
    const { error } = await db.from(data.table).delete().eq(config.pk, data.id);
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      `${data.table}.delete`,
      data.table,
      data.id,
      before,
      null,
      data.reason,
    );
    return { ok: true };
  });

/* ---------------- Configurações do site ---------------- */

export const listSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "content:write");
    const { data, error } = await db
      .from("site_settings")
      .select("*")
      .order("group_name")
      .order("key");
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{
      key: string;
      group_name: string;
      label: string;
      is_public: boolean;
      value: Cell;
    }>;
  });

export const saveSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        key: z.string().min(2).max(120),
        value: z.string().max(4000),
        group: z.string().min(2).max(60).optional(),
        label: z.string().min(2).max(120).optional(),
        isPublic: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "content:write");
    if (data.key === "payments.asaas_controlled_test")
      throw new Error("Autorização do teste Asaas não pode ser alterada nas configurações gerais.");
    if (data.key === OFFER_CAROUSEL_KEY) {
      try {
        offerCarouselSchema.parse(JSON.parse(data.value));
      } catch {
        throw new Error(
          "Configurações do carrossel inválidas. A velocidade deve estar entre 0 e 100.",
        );
      }
    }
    const { data: before } = await db
      .from("site_settings")
      .select("*")
      .eq("key", data.key)
      .maybeSingle();
    const row = {
      key: data.key,
      value: data.value,
      group_name: data.group ?? before?.group_name ?? "geral",
      label: data.label ?? before?.label ?? data.key,
      is_public: data.isPublic ?? before?.is_public ?? true,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    };
    const { error } = await db.from("site_settings").upsert(row, { onConflict: "key" });
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "settings.update", "site_setting", data.key, before, row);
    return { ok: true };
  });

/* ---------------- Carteira ---------------- */

export const listWalletLedger = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid().optional(),
        page: z.number().int().min(1).max(100000).default(1),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:read");
    const { from, to } = ledgerRange(data.page);
    let query = db
      .from("wallet_ledger")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
    if (data.userId) query = query.eq("user_id", data.userId);
    const { data: rows, error, count } = await query;
    if (error) throw new Error("Não foi possível carregar o extrato da carteira.");
    const ids = [
      ...new Set((rows ?? []).map((r: Record<string, unknown>) => r["user_id"] as string)),
    ];
    const { data: people } = ids.length
      ? await db.from("profiles").select("user_id,username,email").in("user_id", ids)
      : { data: [] };
    const byUser = new Map(
      (people ?? []).map((p: Record<string, unknown>) => [p["user_id"] as string, p]),
    );
    return {
      page: data.page,
      pageSize: LEDGER_PAGE,
      total: count ?? 0,
      rows: (rows ?? []).map((row: Record<string, unknown>) => ({
        ...row,
        customer: (byUser.get(row["user_id"] as string)?.["username"] as string) ?? "—",
      })) as AdminRow[],
    };
  });

export const adjustWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        realCents: z.number().int().min(-1000000).max(1000000),
        promoCents: z.number().int().min(-1000000).max(1000000),
        reason: z
          .string()
          .trim()
          .min(8, "Informe o motivo da alteração (mínimo de 8 caracteres).")
          .max(300),
        environment: z.enum(["production", "sandbox"]),
        // Identificador da solicitação: repetir a mesma solicitação não cria novo lançamento.
        requestId: z.string().min(8).max(64).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    if (data.realCents === 0 && data.promoCents === 0)
      throw new Error("Informe um valor diferente de zero.");
    const db = await admin(context, "finance:write");
    // 2FA obrigatório SEMPRE para lançamento manual (produção e sandbox); não há interruptor que desligue.
    const requestId = data.requestId ?? crypto.randomUUID();
    const logEvent = async (outcome: "success" | "refused", reason: string) =>
      db.from("security_events").insert({
        user_id: context.userId,
        kind: "wallet.adjust",
        severity: outcome === "success" ? "info" : "warning",
        ip: await requestIp(),
        description: `Lançamento manual de saldo (${data.environment}) — ${outcome === "success" ? "sucesso" : "recusado"}`,
        metadata: {
          outcome,
          reason,
          environment: data.environment,
          request_id: requestId,
          target_user_id: data.userId,
          real_delta: data.realCents,
          promo_delta: data.promoCents,
        },
      } as never);
    // Produção: exige comprovante + código por e-mail/WhatsApp do próprio admin. Nenhum canal está
    // configurado, então o crédito real fica BLOQUEADO no servidor (sem simular envio).
    if (data.environment === "production") {
      await logEvent("refused", "production_channel_unavailable");
      throw new Error(
        "Lançamento de saldo real indisponível: o envio do código de confirmação por e-mail ou WhatsApp ainda não está configurado.",
      );
    }
    // Sandbox: sem código e sem comprovante; continua exigindo sessão, permissão financeira e auditoria.
    const { data: id, error } = await db.rpc("admin_adjust_wallet_service", {
      _actor: context.userId,
      _target: data.userId,
      _real_delta: data.realCents,
      _promo_delta: data.promoCents,
      _reason: data.reason,
      _environment: data.environment,
      _idempotency_key: requestId,
    });
    await logEvent(error ? "refused" : "success", error ? "db_refused" : "ok");
    if (error) {
      // Traduz os códigos técnicos do banco em mensagens claras para o operador.
      const friendly: Record<string, string> = {
        REASON_REQUIRED: "Informe o motivo da alteração (mínimo de 8 caracteres).",
        ZERO_ADJUSTMENT: "Informe um valor diferente de zero.",
        INSUFFICIENT_BALANCE: "O saldo do cliente ficaria negativo com esse lançamento.",
        INVALID_ENVIRONMENT: "Ambiente inválido.",
        FORBIDDEN: "Você não tem permissão para alterar saldos.",
        NOT_APPROVER: "Somente Super Admin ou aprovador financeiro pode creditar saldo.",
      };
      const code = Object.keys(friendly).find((key) => error.message.includes(key));
      throw new Error(code ? friendly[code]! : error.message);
    }
    // A própria função do banco já grava o log de auditoria; evitar registro duplicado.
    return { id: String(id ?? "") };
  });

export const createSandboxOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        productId: z.number().int(),
        quantity: z.number().int().min(1).max(10),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "orders:write");
    const { data: id, error } = await db.rpc("create_sandbox_order_service", {
      _actor: context.userId,
      _target: data.userId,
      _product_id: data.productId,
      _quantity: data.quantity,
      _idempotency_key: crypto.randomUUID(),
    });
    if (error)
      throw new Error(
        error.message.includes("SANDBOX_REAL_PRODUCT")
          ? "Saldo sandbox só compra produtos fictícios [TESTE]."
          : error.message,
      );
    await audit(
      db,
      context.userId,
      "order.sandbox.create",
      "order",
      String(id ?? ""),
      null,
      { ...data },
      "Pedido de teste (sandbox)",
    );
    return { id: String(id ?? "") };
  });

/* ---------------- Clientes ---------------- */

export const updateCustomer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        username: z.string().min(3).max(40),
        displayName: z.string().max(80).optional(),
        phone: z.string().min(3).max(40),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "customers:write");
    const { data: before } = await db
      .from("profiles")
      .select("*")
      .eq("user_id", data.userId)
      .maybeSingle();
    const { error } = await db
      .from("profiles")
      .update({
        username: data.username,
        display_name: data.displayName ?? null,
        phone: data.phone,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "customer.update", "profile", data.userId, before, data);
    return { ok: true };
  });

export const endCustomerSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ userId: z.string().uuid(), reason: z.string().max(300).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await admin(context, "security:write");
    void data; // Do not pass a UUID as the JWT argument or fabricate a session.
    return refuseUnsupportedCustomerRevocation();
  });

/** Cria uma conta real (cliente ou equipe) direto pelo Admin. */
export const createUserAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        email: z.string().email(),
        password: z.string().min(8).max(72),
        username: z.string().min(3).max(40),
        phone: z.string().min(8).max(40),
        role: z
          .enum([
            "super_admin",
            "admin",
            "catalog_manager",
            "order_manager",
            "support_agent",
            "finance_manager",
            "content_manager",
            "security_manager",
          ])
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "customers:write");
    const email = data.email.trim().toLowerCase();
    const username = data.username.trim();
    const phone = data.phone.trim();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: { username, phone, display_name: username },
    });
    if (error || !created?.user)
      throw new Error(
        error?.message?.includes("already")
          ? "Já existe uma conta com este e-mail."
          : (error?.message ?? "Não foi possível criar a conta."),
      );
    const userId = created.user.id;
    await db.from("profiles").upsert(
      {
        user_id: userId,
        username,
        email,
        phone,
        display_name: username,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (data.role) {
      if (!(await hasSuperAdmin(db, context.userId)))
        throw new Error(
          "Apenas um super administrador pode criar contas com acesso administrativo.",
        );
      await db
        .from("user_roles")
        .insert({ user_id: userId, role: data.role, created_by: context.userId });
    }
    await audit(db, context.userId, "user.create", "profile", userId, null, {
      email,
      username,
      role: data.role ?? "cliente",
    });
    return { userId };
  });

/** Define uma nova senha para qualquer conta (ação auditada). */
export const setUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        password: z.string().min(8).max(72),
        reason: z.string().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "security:write");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      password: data.password,
    });
    if (error) throw new Error("Não foi possível alterar a senha desta conta.");
    await audit(
      db,
      context.userId,
      "user.password.set",
      "profile",
      data.userId,
      null,
      null,
      data.reason,
    );
    return { ok: true };
  });

/** Destino fixo do link: só o endereço da própria loja, nunca um valor enviado por quem chama. */
async function trustedResetUrl() {
  const { serverRequestOriginInfo } = await import("@/lib/request-origin.server");
  const { isSameSite } = await import("@/lib/login-failure-guard");
  const { origin, hosts } = serverRequestOriginInfo();
  const base = origin && isSameSite(origin, hosts) ? origin : "https://francocontingencia.com";
  return `${new URL(base).origin}/reset-password`;
}

/**
 * Envia o e-mail de redefinição de senha para o próprio usuário.
 * Quem chama informa só a conta (userId); o destinatário é o e-mail cadastrado
 * dessa conta, lido no servidor — nunca um endereço enviado na requisição.
 */
export const sendPasswordReset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "customers:write");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: target, error: lookupError } = await supabaseAdmin.auth.admin.getUserById(
      data.userId,
    );
    const email = target?.user?.email?.trim().toLowerCase();
    if (lookupError || !email) throw new Error("Conta não encontrada ou sem e-mail cadastrado.");
    const { error } = await supabaseAdmin.auth.resetPasswordForEmail(email, {
      redirectTo: await trustedResetUrl(),
    });
    if (error) throw new Error("Não foi possível enviar o e-mail de redefinição.");
    await audit(db, context.userId, "user.password.reset_email", "profile", data.userId, null, {
      email,
    });
    return { ok: true };
  });

async function hasSuperAdmin(db: SupabaseClient, userId: string) {
  const { data } = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "super_admin")
    .maybeSingle();
  return Boolean(data);
}

/* ---------------- Administradores e segurança ---------------- */

export const listAdmins = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "security:read");
    const [roles, permissions] = await Promise.all([
      db.from("user_roles").select("id,user_id,role,created_at").order("created_at"),
      db.from("role_permissions").select("role,permission").order("role"),
    ]);
    if (roles.error || permissions.error)
      throw new Error("Não foi possível carregar os administradores.");
    const ids = [
      ...new Set((roles.data ?? []).map((r: Record<string, unknown>) => r["user_id"] as string)),
    ];
    const { data: people } = ids.length
      ? await db.from("profiles").select("user_id,username,email").in("user_id", ids)
      : { data: [] };
    const byUser = new Map(
      (people ?? []).map((p: Record<string, unknown>) => [p["user_id"] as string, p]),
    );
    return {
      admins: (roles.data ?? []).map((r: Record<string, unknown>) => ({
        id: r["id"] as string,
        userId: r["user_id"] as string,
        role: r["role"] as string,
        username: (byUser.get(r["user_id"] as string)?.["username"] as string) ?? "—",
        email: (byUser.get(r["user_id"] as string)?.["email"] as string) ?? "",
      })),
      permissions: (permissions.data ?? []) as Array<{ role: string; permission: string }>,
    };
  });

const roleSchema = z.enum([
  "super_admin",
  "admin",
  "catalog_manager",
  "order_manager",
  "support_agent",
  "finance_manager",
  "content_manager",
  "security_manager",
]);

const DENIED = "Acesso negado.";

/**
 * Guarda exclusiva da gestão de funções administrativas: apenas super_admin.
 * Nem `security:write` nem qualquer outra permissão concedem este direito.
 * Toda negativa é registrada na auditoria e devolve mensagem genérica.
 */
async function roleGuard(
  context: Ctx,
  action: string,
  target: Record<string, unknown>,
  _touchesSuperAdmin: boolean,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const deny = async (motive: string) => {
    await audit(db, context.userId, `${action}.denied`, "user_role", null, null, target, motive);
    throw new Error(DENIED);
  };
  const aal =
    typeof context.claims["aal"] === "string" ? (context.claims["aal"] as string) : "aal1";
  if (ADMIN_MFA_REQUIRED && aal !== "aal2") await deny("2fa_required");
  const { data: roleRows, error } = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  if (error) await deny("role_lookup_failed");
  const roles = (roleRows ?? []).map((r: Record<string, unknown>) => String(r["role"]));
  if (roles.length === 0) await deny("no_admin_role");
  if (!roles.includes("super_admin")) await deny("missing_admin_roles_write");
  return db;
}

export const grantRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ email: z.string().email(), role: roleSchema }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const email = data.email.trim().toLowerCase();
    const db = await roleGuard(
      context,
      "role.grant",
      { email, role: data.role },
      data.role === "super_admin",
    );
    const { data: profile } = await db
      .from("profiles")
      .select("user_id")
      .eq("email", email)
      .maybeSingle();
    if (!profile) throw new Error("Nenhuma conta encontrada com este e-mail.");
    if (profile["user_id"] === context.userId) {
      await audit(
        db,
        context.userId,
        "role.grant.denied",
        "user_role",
        context.userId,
        null,
        { email, role: data.role },
        "self_grant",
      );
      throw new Error(DENIED);
    }
    const { error } = await db
      .from("user_roles")
      .insert({ user_id: profile["user_id"], role: data.role, created_by: context.userId });
    if (error && !error.message.includes("duplicate")) throw new Error(error.message);
    await audit(db, context.userId, "role.grant", "user_role", profile["user_id"] as string, null, {
      role: data.role,
    });
    return { ok: true };
  });

export const revokeRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: target } = await (supabaseAdmin as unknown as SupabaseClient)
      .from("user_roles")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const targetRole = target ? String(target["role"]) : null;
    const db = await roleGuard(
      context,
      "role.revoke",
      { id: data.id, role: targetRole },
      targetRole === "super_admin",
    );
    if (!target) throw new Error("Registro não encontrado.");
    const { count: superAdmins } =
      targetRole === "super_admin"
        ? await db
            .from("user_roles")
            .select("id", { count: "exact", head: true })
            .eq("role", "super_admin")
        : { count: 0 };
    const decision = checkRevoke({
      targetRole,
      targetUserId: target["user_id"] ? String(target["user_id"]) : null,
      actorUserId: context.userId,
      superAdminCount: superAdmins ?? 0,
    });
    if (!decision.allowed) {
      await audit(
        db,
        context.userId,
        "role.revoke.denied",
        "user_role",
        data.id,
        null,
        { role: targetRole },
        decision.reason,
      );
      throw new Error(
        decision.reason === "last_super_admin"
          ? "É preciso manter pelo menos um super administrador."
          : DENIED,
      );
    }
    const { error } = await db.from("user_roles").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "role.revoke", "user_role", data.id, target, null);
    return { ok: true };
  });

export const listSecurityActivities = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "security:read");
    const { data, error } = await db
      .from("security_activities")
      .select("id,user_id,event_type,summary,status,masked_ip,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return (data ?? []) as AdminRow[];
  });

/* ---------------- Produtos: duplicar e excluir ---------------- */

export const duplicateProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.number().int() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: original, error } = await db
      .from("products")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !original) throw new Error("Produto não encontrado.");
    const copy: Record<string, unknown> = { ...original };
    delete copy["id"];
    delete copy["created_at"];
    copy["name"] = `${String(original["name"]).slice(0, 140)} (cópia)`;
    copy["active"] = false;
    copy["archived_at"] = null;
    copy["updated_at"] = new Date().toISOString();
    const { data: created, error: insertError } = await db
      .from("products")
      .insert(copy)
      .select()
      .maybeSingle();
    if (insertError) throw new Error(insertError.message);
    await audit(
      db,
      context.userId,
      "product.duplicate",
      "product",
      String(created?.["id"] ?? ""),
      original,
      created,
    );
    return { id: created?.["id"] as number };
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.number().int(), reason: z.string().max(300).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { count } = await db
      .from("order_items")
      .select("id", { count: "exact", head: true })
      .eq("product_id", data.id);
    if ((count ?? 0) > 0)
      throw new Error("Este produto já tem pedidos. Use arquivar em vez de excluir.");
    const { data: before } = await db.from("products").select("*").eq("id", data.id).maybeSingle();
    const { error } = await db.from("products").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(
      db,
      context.userId,
      "product.delete",
      "product",
      String(data.id),
      before,
      null,
      data.reason,
    );
    return { ok: true };
  });

/** Configuração "Exigir 2FA para alterações manuais de saldo" — leitura e escrita só por Super Admin. */
async function requireSuperAdmin(context: {
  supabase: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }> };
  userId: string;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!data) throw new Error("Somente Super Admin.");
  return supabaseAdmin;
}
export const getWalletMfaSetting = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await requireSuperAdmin(context as never);
    const { data } = await db
      .from("site_settings")
      .select("value,updated_at")
      .eq("key", "security.wallet_adjust_require_2fa")
      .maybeSingle();
    return {
      required: data ? data.value !== false : true,
      updatedAt: (data?.updated_at as string | null) ?? null,
      sessionAal: String(context.claims["aal"] ?? "aal1"),
    };
  });
export const setWalletMfaSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ required: z.boolean() }).strict().parse(d))
  .handler(async ({ context, data }) => {
    const db = await requireSuperAdmin(context as never);
    if (!data.required)
      throw new Error("O 2FA para lançamentos de saldo é obrigatório e não pode ser desligado.");
    const key = "security.wallet_adjust_require_2fa";
    const { data: before } = await db
      .from("site_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    const { error } = await db
      .from("site_settings")
      .update({ value: data.required as never, updated_at: new Date().toISOString() } as never)
      .eq("key", key);
    if (error) throw new Error("Não foi possível salvar a configuração.");
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "security.wallet_2fa.set",
      entity_type: "site_setting",
      entity_id: key,
      before_data: { required: before?.value ?? null } as never,
      after_data: { required: data.required } as never,
      reason: data.required ? "2FA para saldo ATIVADO" : "2FA para saldo DESATIVADO",
    } as never);
    return { required: data.required };
  });
