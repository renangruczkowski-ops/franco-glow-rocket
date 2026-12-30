import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

export type PixChargeRow = {
  kind: "pedido" | "carteira";
  id: string;
  txid: string;
  provider: string;
  environment: string;
  status: string;
  amountCents: number;
  label: string;
  customer: string | null;
  createdAt: string;
};

/** Admin: lista as cobranças PIX criadas (pedidos e recargas), sem dados sensíveis. */
export const listPixCharges = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PixChargeRow[]> => {
    await admin(context, "finance:read");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [attempts, topups] = await Promise.all([
      db
        .from("payment_attempts")
        .select("id,order_id,status,amount_cents,environment,external_reference,created_at")
        .eq("method", "pix")
        .order("created_at", { ascending: false })
        .limit(200),
      db
        .from("wallet_topups")
        .select(
          "id,user_id,status,amount_cents,environment,provider,provider_payment_id,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    const orderIds = [...new Set((attempts.data ?? []).map((a) => a.order_id))];
    const { data: orders } = orderIds.length
      ? await db.from("orders").select("id,order_number,user_id,status").in("id", orderIds)
      : { data: [] as { id: string; order_number: number; user_id: string; status: string }[] };
    const orderMap = new Map((orders ?? []).map((o) => [o.id, o]));
    const userIds = [
      ...new Set([
        ...(orders ?? []).map((o) => o.user_id),
        ...(topups.data ?? []).map((t) => t.user_id),
      ]),
    ];
    const { data: profiles } = userIds.length
      ? await db.from("profiles").select("user_id,username,display_name").in("user_id", userIds)
      : { data: [] as { user_id: string; username: string | null; display_name: string | null }[] };
    const name = new Map(
      (profiles ?? []).map((p) => [p.user_id, p.display_name || p.username || null]),
    );
    const ref = (r: string | null) => {
      const [p, ...rest] = (r ?? "").split(":");
      return {
        provider: rest.length && p ? p : "—",
        txid: rest.length ? rest.join(":") : (r ?? "—"),
      };
    };
    const rows: PixChargeRow[] = [
      ...(attempts.data ?? []).map((a) => {
        const o = orderMap.get(a.order_id);
        const r = ref(a.external_reference);
        return {
          kind: "pedido" as const,
          id: a.id,
          txid: r.txid,
          provider: r.provider,
          environment: a.environment,
          status: `${a.status}${o ? ` · pedido ${o.status}` : ""}`,
          amountCents: a.amount_cents,
          label: o ? `Pedido #${o.order_number}` : "Pedido",
          customer: o ? (name.get(o.user_id) ?? null) : null,
          createdAt: a.created_at,
        };
      }),
      ...(topups.data ?? []).map((t) => {
        const r = ref(t.provider_payment_id);
        return {
          kind: "carteira" as const,
          id: t.id,
          txid: t.provider === "sicoob" ? r.txid : (t.provider_payment_id ?? "—"),
          provider: t.provider,
          environment: t.environment,
          status: t.status,
          amountCents: t.amount_cents,
          label: "Recarga da carteira",
          customer: name.get(t.user_id) ?? null,
          createdAt: t.created_at,
        };
      }),
    ];
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });

/** Admin: consulta agora no Sicoob uma cobrança (mesma conferência segura do checkout). */
export const recheckPixCharge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ txid: z.string().regex(/^[A-Za-z0-9]{26,35}$/) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    // Conferir e aplicar a cobrança confirma pagamento e dispara a entrega: precisa de escrita, não só de leitura.
    await admin(context, "finance:write");
    const { applySicoobCob } = await import("@/lib/sicoob.server");
    try {
      const r = await applySicoobCob(data.txid);
      return { result: r.matched ? String(r.result) : "não encontrada" };
    } catch {
      return { result: "Falha ao consultar o Sicoob" };
    }
  });

const PIX_MODE = z.enum(["all", "admin", "off"]);

/** Admin: situação do interruptor do PIX real no checkout. */
export const getPixCheckoutMode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await admin(context, "finance:read");
    const { sicoobCheckoutMode, sicoobConfigStatus } = await import("@/lib/sicoob.server");
    const status = sicoobConfigStatus();
    return {
      mode: await sicoobCheckoutMode(),
      bridgeConfigured: status.bridgeConfigured && status.pixKeyConfigured,
    };
  });

/** Admin: liga/desliga o PIX real no checkout (todos, só Admin ou desligado). Fica registrado no histórico. */
export const setPixCheckoutMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ mode: PIX_MODE }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const { PIX_MODE_SETTING_KEY, sicoobCheckoutMode } = await import("@/lib/sicoob.server");
    const before = await sicoobCheckoutMode();
    const { error } = await db.from("site_settings").upsert(
      {
        key: PIX_MODE_SETTING_KEY,
        value: data.mode,
        group_name: "pagamentos",
        is_public: false,
        label: "PIX real no checkout (all = todos, admin = só Admin, off = desligado)",
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" },
    );
    if (error) throw new Error("Não foi possível salvar.");
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "payments.pix_checkout_mode",
      entity_type: "site_settings",
      entity_id: PIX_MODE_SETTING_KEY,
      before_data: { mode: before } as never,
      after_data: { mode: data.mode } as never,
      reason: null,
    });
    return { mode: await sicoobCheckoutMode() };
  });

const PROVIDER = z.enum(["sicoob", "asaas"]);

/** Admin: provedor do PIX dos NOVOS pedidos e situação do Asaas de produção (sem expor segredos). */
export const getPixProvider = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await admin(context, "finance:read");
    const { pixProvider } = await import("@/lib/pix-provider.server");
    const { asaasProductionStatus } = await import("@/lib/asaas-production.server");
    return { provider: await pixProvider(), asaas: asaasProductionStatus() };
  });

/** Admin: troca o provedor dos NOVOS pedidos. Pedidos existentes continuam no provedor que os criou. */
export const setPixProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ provider: PROVIDER }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const { pixProvider, PIX_PROVIDER_SETTING_KEY } = await import("@/lib/pix-provider.server");
    if (data.provider === "asaas") {
      const { asaasProductionStatus } = await import("@/lib/asaas-production.server");
      const s = asaasProductionStatus();
      if (!s.configured)
        throw new Error(
          "Asaas de produção não configurado (ambiente, chave de produção e token do aviso).",
        );
      if (!s.chargesEnabled)
        throw new Error("Cobranças Asaas de produção estão desligadas no servidor.");
    }
    const before = await pixProvider();
    const { error } = await db.from("site_settings").upsert(
      {
        key: PIX_PROVIDER_SETTING_KEY,
        value: data.provider,
        group_name: "pagamentos",
        is_public: false,
        label: "Provedor do PIX de novos pedidos (sicoob/asaas)",
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" },
    );
    if (error) throw new Error("Não foi possível salvar.");
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "payments.pix_provider",
      entity_type: "site_settings",
      entity_id: PIX_PROVIDER_SETTING_KEY,
      before_data: { provider: before } as never,
      after_data: { provider: data.provider } as never,
      reason: null,
    });
    return { provider: await pixProvider() };
  });
