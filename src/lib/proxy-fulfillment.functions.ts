import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import {
  MANUAL_ACTIONS,
  checkoutReadiness,
  manualActionError,
  outcomeAfterAttempt,
  transition,
  type FulfillmentAction,
  type FulfillmentState,
} from "@/lib/proxy-fulfillment";
import { MutationError, readMutationGate } from "@/lib/proxybr-orders";
import { unwrapList } from "@/lib/admin-read";

type Row = {
  id: string;
  subscription_id: string;
  state: string;
  payment_method: string | null;
  payment_reference: string | null;
  amount_cents: number;
  supplier_order_uuid: string | null;
  attempt_count: number;
  in_flight_since: string | null;
  last_error_code: string | null;
  last_error: string | null;
  is_qa: boolean;
  created_at: string;
  updated_at: string;
};

/** Fila operacional para o Admin (sem credenciais). Custo do fornecedor só aqui. */
export const adminListFulfillments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "orders:read");
    const [
      { data: rows, error: rowsError },
      { data: methods, error: methodsError },
      { data: subs, error: subsError },
    ] = await Promise.all([
      db
        .from("proxy_fulfillments" as never)
        .select(
          "id,subscription_id,state,payment_method,payment_reference,amount_cents,supplier_order_uuid,attempt_count,in_flight_since,last_error_code,last_error,is_qa,created_at,updated_at",
        )
        .order("updated_at", { ascending: false })
        .limit(200),
      db.from("payment_methods").select("code,enabled,gateway_configured"),
      db
        .from("proxy_subscriptions")
        .select("id,number,plan_id,plan_snapshot,status,total_cents,is_qa,created_at")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    // Falha de leitura é erro explícito — nunca uma fila vazia fingindo estar tudo certo.
    if (rowsError || methodsError || subsError)
      throw new Error("Não foi possível carregar a fila de entregas.");
    const list = (rows ?? []) as Row[];
    const ids = list.map((r) => r.id);
    const events = unwrapList(
      ids.length
        ? await db
            .from("proxy_fulfillment_events" as never)
            .select("fulfillment_id,from_state,to_state,reason,created_at")
            .in("fulfillment_id", ids)
            .order("created_at")
        : { data: [], error: null },
      "a fila de entregas",
    );
    const planIds = [...new Set((subs ?? []).map((s) => s.plan_id).filter(Boolean))] as string[];
    const plans = unwrapList(
      planIds.length
        ? await db.from("proxy_plans").select("id,public_name,supplier_slug").in("id", planIds)
        : { data: [], error: null },
      "a fila de entregas",
    );
    const slugs = [...new Set(plans.map((p) => p.supplier_slug).filter(Boolean))] as string[];
    const cat = unwrapList(
      slugs.length
        ? await db
            .from("proxy_supplier_catalog" as never)
            .select("slug,cost_cents")
            .in("slug", slugs)
        : { data: [], error: null },
      "a fila de entregas",
    );
    const costBySlug = new Map(
      ((cat ?? []) as { slug: string; cost_cents: number | null }[]).map((c) => [
        c.slug,
        c.cost_cents,
      ]),
    );
    const planById = new Map((plans ?? []).map((p) => [p.id, p]));
    const subById = new Map((subs ?? []).map((s) => [s.id, s]));
    const withFulfillment = new Set(list.map((r) => r.subscription_id));
    return {
      rows: list.map((r) => {
        const s = subById.get(r.subscription_id);
        const p = s?.plan_id ? planById.get(s.plan_id) : undefined;
        return {
          ...r,
          number: s?.number ?? null,
          plan_name: p?.public_name ?? null,
          supplier_linked: Boolean(p?.supplier_slug),
          supplier_cost_cents: p?.supplier_slug ? (costBySlug.get(p.supplier_slug) ?? null) : null,
          events: (
            (events ?? []) as {
              fulfillment_id: string;
              from_state: string | null;
              to_state: string;
              reason: string | null;
              created_at: string;
            }[]
          )
            .filter((e) => e.fulfillment_id === r.id)
            .map(({ fulfillment_id: _f, ...e }) => e),
        };
      }),
      openable: (subs ?? [])
        .filter((s) => !withFulfillment.has(s.id))
        .map((s) => ({ id: s.id, number: s.number, total_cents: s.total_cents, is_qa: s.is_qa })),
      gate: readMutationGate(process.env),
      checkout: checkoutReadiness((methods ?? []) as never, true).map((c) =>
        c.method === "wallet"
          ? {
              ...c,
              ready: false,
              blocked: "Desconto real desligado: só carteira de teste para pedidos de teste.",
            }
          : c,
      ),
      tokenConfigured: Boolean(process.env["PROXYBR_API_TOKEN"]),
    };
  });

async function audit(
  db: Awaited<ReturnType<typeof admin>>,
  actor: string,
  action: string,
  id: string,
  before: unknown,
  after: unknown,
  reason: string,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: "proxy_fulfillment",
    entity_id: id,
    before_data: before as never,
    after_data: after as never,
    reason,
  } as never);
}

/** Ação manual auditada. Nova tentativa/entregue exigem confirmação de consulta ao fornecedor. */
export const adminFulfillmentAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(MANUAL_ACTIONS as [FulfillmentAction, ...FulfillmentAction[]]),
        reason: z.string().trim().min(10).max(500),
        supplierChecked: z.boolean().default(false),
      })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context, "orders:write");
    const guard = manualActionError(data.action, data.supplierChecked);
    if (guard) throw new Error(guard);
    const { data: row } = await db
      .from("proxy_fulfillments" as never)
      .select("state,supplier_order_uuid,attempt_count")
      .eq("id", data.id)
      .maybeSingle();
    if (!row) throw new Error("Contratação não encontrada.");
    const history = row as { supplier_order_uuid: string | null; attempt_count: number };
    if (data.action === "admin_retry" && (history.supplier_order_uuid || history.attempt_count > 0))
      throw new Error("Já houve tentativa; recupere por consulta, sem nova compra.");
    if (data.action === "admin_mark_provisioned")
      throw new Error("Entregue somente após validar e gravar os proxies pela sincronização.");
    const from = (row as { state: FulfillmentState }).state;
    const to = transition(from, data.action);
    const { data: upd } = await db
      .from("proxy_fulfillments" as never)
      .update({ state: to, updated_at: new Date().toISOString() } as never)
      .eq("id", data.id)
      .eq("state", from)
      .select("id");
    if (!upd || (upd as unknown[]).length !== 1) throw new Error("Estado mudou; recarregue.");
    await db.from("proxy_fulfillment_events" as never).insert({
      fulfillment_id: data.id,
      from_state: from,
      to_state: to,
      actor_user_id: context.userId,
      reason: data.reason,
    } as never);
    await audit(
      db,
      context.userId,
      `proxy_fulfillment.${data.action}`,
      data.id,
      { state: from },
      { state: to, supplierChecked: data.supplierChecked },
      data.reason,
    );
    return { state: to };
  });

/** Abre o acompanhamento de um pedido (um por pedido; repetir devolve o mesmo). */
export const adminOpenFulfillment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ subscriptionId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin(context, "orders:write");
    const { data: id, error } = await db.rpc(
      "proxy_fulfillment_open" as never,
      { p_subscription: data.subscriptionId, p_actor: context.userId } as never,
    );
    if (error) throw new Error("Não foi possível abrir o acompanhamento.");
    await audit(
      db,
      context.userId,
      "proxy_fulfillment.open",
      String(id),
      null,
      { subscription_id: data.subscriptionId },
      "abertura de acompanhamento",
    );
    return { id: String(id) };
  });

const WALLET_ERRORS: Record<string, string> = {
  INSUFFICIENT_BALANCE: "Saldo de teste insuficiente.",
  REAL_DEBIT_DISABLED: "Desconto de saldo real desligado.",
  INVALID_STATE: "A contratação não está aguardando pagamento.",
  INVALID_AMOUNT: "Valor inválido.",
};

/** Pagamento com carteira de TESTE (só pedidos QA). Idempotente por contratação. */
export const adminPayFulfillmentWalletQa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin(context, "finance:write");
    const { data: entry, error } = await db.rpc(
      "proxy_fulfillment_pay_wallet" as never,
      { p_id: data.id, p_actor: context.userId } as never,
    );
    if (error) {
      const code = Object.keys(WALLET_ERRORS).find((k) => error.message.includes(k));
      throw new Error(
        (code ? WALLET_ERRORS[code] : undefined) ??
          "Não foi possível registrar o pagamento de teste.",
      );
    }
    await audit(
      db,
      context.userId,
      "proxy_fulfillment.pay_wallet_qa",
      data.id,
      null,
      { ledger_entry: entry },
      "pagamento de teste pela carteira",
    );
    return { ledgerEntry: String(entry) };
  });

/** Simula o resultado da compra para pedidos QA, sem rede. Passa pela mesma trava de execução única. */
export const adminSimulateQaOutcome = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ id: z.string().uuid(), outcome: z.enum(["success", "failure", "indeterminate"]) })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context, "orders:write");
    const { data: f } = await db
      .from("proxy_fulfillments" as never)
      .select("state,is_qa")
      .eq("id", data.id)
      .maybeSingle();
    const row = f as { state: FulfillmentState; is_qa: boolean } | null;
    if (!row) throw new Error("Contratação não encontrada.");
    if (!row.is_qa) throw new Error("Simulação só para pedidos de teste.");
    const now = new Date().toISOString();
    if (row.state === "payment_confirmed") {
      const to = transition(row.state, "authorize_purchase");
      await db
        .from("proxy_fulfillments" as never)
        .update({ state: to, updated_at: now } as never)
        .eq("id", data.id)
        .eq("state", row.state);
      await db.from("proxy_fulfillment_events" as never).insert({
        fulfillment_id: data.id,
        from_state: row.state,
        to_state: to,
        actor_user_id: context.userId,
        reason: "qa:authorize",
      } as never);
    } else if (row.state !== "purchase_authorized")
      throw new Error("Simulação exige pagamento confirmado.");
    const { data: claimed } = await db.rpc(
      "proxy_fulfillment_claim" as never,
      { p_id: data.id } as never,
    );
    if (claimed !== true) throw new Error("Já em andamento em outra execução.");
    const err =
      data.outcome === "success"
        ? null
        : new MutationError(
            "Simulação QA",
            data.outcome === "failure" ? "insufficient_balance" : "timeout",
            data.outcome === "indeterminate",
          );
    const to = transition("purchase_in_flight", outcomeAfterAttempt(err).action);
    await db
      .from("proxy_fulfillments" as never)
      .update({
        state: to,
        last_error_code: err?.code ?? null,
        last_error: err ? `QA: ${err.code}` : null,
        updated_at: now,
      } as never)
      .eq("id", data.id)
      .eq("state", "purchase_in_flight");
    await db.from("proxy_fulfillment_events" as never).insert({
      fulfillment_id: data.id,
      from_state: "purchase_in_flight",
      to_state: to,
      actor_user_id: context.userId,
      reason: `qa:${data.outcome}`,
    } as never);
    await audit(
      db,
      context.userId,
      "proxy_fulfillment.simulate_qa",
      data.id,
      null,
      { state: to },
      `simulação QA: ${data.outcome}`,
    );
    return { state: to };
  });

/** Executa a compra autorizada uma única vez. Com o gate desligado, recusa antes de qualquer rede. */
export const adminExecuteFulfillment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin(context, "orders:write");
    if (!readMutationGate(process.env).enabled)
      throw new Error("Compra no fornecedor desligada no servidor.");
    const { data: f } = await db
      .from("proxy_fulfillments" as never)
      .select(
        "id,subscription_id,owner_id,state,is_qa,request_payload,attempt_count,supplier_order_uuid",
      )
      .eq("id", data.id)
      .maybeSingle();
    const row = f as {
      id: string;
      subscription_id: string;
      owner_id: string;
      state: FulfillmentState;
      is_qa: boolean;
      request_payload: never;
      attempt_count: number;
      supplier_order_uuid: string | null;
    } | null;
    if (!row) throw new Error("Contratação não encontrada.");
    if (row.is_qa) throw new Error("Pedidos de teste nunca são enviados ao fornecedor.");
    if (row.attempt_count > 0 || row.supplier_order_uuid)
      throw new Error("Já houve tentativa; consulte a operação existente, sem recompra.");
    const { checkDeliveryFunctions, recordPreflightBlock } =
      await import("./proxy-delivery-preflight.server");
    const pre = await checkDeliveryFunctions(db as never);
    if (!pre.ok) {
      await recordPreflightBlock(db, row.id, row.state, pre);
      throw new Error(pre.reason);
    }
    const { withProxyAdmission } = await import("./proxy-admission.server");
    return withProxyAdmission(db, "supplier", row.subscription_id, async () => {
      const { data: claimed } = await db.rpc(
        "proxy_fulfillment_claim" as never,
        { p_id: row.id } as never,
      );
      if (claimed !== true) throw new Error("Compra já em andamento ou não autorizada.");

      const { proxyBrOrdersFromEnv } = await import("@/lib/proxybr-orders.server");
      const client = await proxyBrOrdersFromEnv();
      let err: import("@/lib/proxybr-orders").MutationError | null = null;
      let order: Awaited<ReturnType<typeof client.createOrder>> | null = null;
      try {
        order = await client.createOrder(row.request_payload, row.is_qa);
      } catch (e) {
        const { MutationError } = await import("@/lib/proxybr-orders");
        err =
          e instanceof MutationError
            ? e
            : new MutationError("Falha inesperada.", "bad_response", true);
      }
      const { action } = outcomeAfterAttempt(err);
      let to = transition("purchase_in_flight", action);
      if (order) {
        const { storeSupplierOrder, markDeliveryPending } = await import("@/lib/proxy-sync.server");
        const { data: sub } = await db
          .from("proxy_subscriptions")
          .select("id,owner_id,status")
          .eq("id", row.subscription_id)
          .maybeSingle();
        try {
          if (!sub) {
            await markDeliveryPending(
              db as never,
              row.subscription_id,
              "subscription_missing",
              "Assinatura não encontrada; análise necessária.",
            );
            return { state: "indeterminate" };
          }
          await storeSupplierOrder(db as never, sub, order, "compra administrativa");
          return { state: "provisioned" };
        } catch {
          return { state: "indeterminate" };
        }
      }
      if (!err) to = "indeterminate";
      await db
        .from("proxy_fulfillments" as never)
        .update({
          state: to,
          last_error_code: err?.code ?? "delivery_uncertain",
          last_error: err?.message ?? "Resultado não confirmado.",
          updated_at: new Date().toISOString(),
        } as never)
        .eq("id", row.id)
        .eq("state", "purchase_in_flight");
      await db.from("proxy_fulfillment_events" as never).insert({
        fulfillment_id: row.id,
        from_state: "purchase_in_flight",
        to_state: to,
        actor_user_id: context.userId,
        reason: err?.code ?? "ok",
      } as never);
      return { state: to };
    });
  });

/**
 * Retoma a entrega automática de um pedido pago que ficou parado (ex.: vínculo corrigido depois).
 * Reusa o fluxo protegido do checkout: autoriza com trava de estado, trava de execução única e
 * compra uma só vez. Recusa qualquer pedido que já teve tentativa ou compra — sem duplicidade.
 * Com o interruptor do servidor desligado, apenas reavalia e devolve "queued": nenhum gasto.
 */
export const adminResumeFulfillment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ subscriptionId: z.string().uuid(), reason: z.string().trim().min(10).max(500) })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context, "orders:write");
    const { data: f } = await db
      .from("proxy_fulfillments" as never)
      .select("id,state,is_qa,supplier_order_uuid,attempt_count")
      .eq("subscription_id", data.subscriptionId)
      .maybeSingle();
    const row = f as {
      id: string;
      state: FulfillmentState;
      is_qa: boolean;
      supplier_order_uuid: string | null;
      attempt_count: number;
    } | null;
    if (!row) throw new Error("Contratação não encontrada.");
    if (row.is_qa) throw new Error("Pedidos de teste não usam este caminho.");
    if (row.supplier_order_uuid || row.attempt_count > 0)
      throw new Error("Já houve tentativa de compra; use a revisão manual.");
    if (row.state !== "payment_confirmed")
      throw new Error("Só é possível retomar pedidos com pagamento confirmado e parado.");
    const { autoFulfill } = await import("@/lib/proxy-checkout.server");
    const delivery = await autoFulfill(db as never, data.subscriptionId);
    await audit(
      db,
      context.userId,
      "proxy_fulfillment.resume",
      row.id,
      { state: "payment_confirmed" },
      { delivery },
      data.reason,
    );
    return { delivery };
  });

/**
 * Entrega manual: o dono comprou e entregou os proxies fora da automação.
 * Marca a contratação como "manual_delivered" (estado final — nenhuma rotina tenta comprar de novo),
 * ativa a assinatura no painel do cliente e registra evento + auditoria. Nunca compra, nunca cobra,
 * nunca cria credenciais: se os dados reais não estiverem cadastrados, o painel sinaliza a pendência.
 */
export const adminMarkManualDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ id: z.string().uuid(), reason: z.string().trim().min(10).max(500) })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await admin(context, "orders:write");
    const { data: f } = await db
      .from("proxy_fulfillments" as never)
      .select("id,subscription_id,state,is_qa,supplier_order_uuid,attempt_count")
      .eq("id", data.id)
      .maybeSingle();
    const row = f as {
      id: string;
      subscription_id: string;
      state: FulfillmentState;
      is_qa: boolean;
      supplier_order_uuid: string | null;
      attempt_count: number;
    } | null;
    if (!row) throw new Error("Contratação não encontrada.");
    if (row.is_qa) throw new Error("Pedidos de teste não usam este caminho.");
    const from = row.state;
    const to = transition(from, "admin_mark_manual_delivered");
    const now = new Date().toISOString();
    const { data: upd } = await db
      .from("proxy_fulfillments" as never)
      .update({ state: to, updated_at: now } as never)
      .eq("id", row.id)
      .eq("state", from)
      .select("id");
    if (!upd || (upd as unknown[]).length !== 1) throw new Error("Estado mudou; recarregue.");
    await db.from("proxy_fulfillment_events" as never).insert({
      fulfillment_id: row.id,
      from_state: from,
      to_state: to,
      actor_user_id: context.userId,
      reason: data.reason,
    } as never);
    // Assinatura fica ativa para o cliente ver o pedido como entregue; pagamento original preservado.
    await db
      .from("proxy_subscriptions")
      .update({ status: "active", updated_at: now } as never)
      .eq("id", row.subscription_id);
    await audit(
      db,
      context.userId,
      "proxy_fulfillment.manual_delivered",
      row.id,
      { state: from },
      { state: to, subscription_id: row.subscription_id },
      data.reason,
    );
    return { state: to };
  });

/** Credenciais: só o dono do pedido ou Admin com permissão; cada leitura é auditada. */
export const revealProxyCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ subscriptionId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { data: sub } = await context.supabase
      .from("proxy_subscriptions")
      .select("id,owner_id")
      .eq("id", data.subscriptionId)
      .maybeSingle();
    let isAdmin = false;
    if (!sub || sub.owner_id !== context.userId) {
      const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
      const { data: roles } = await db
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .in("role", ["admin", "super_admin"]);
      isAdmin = (roles ?? []).length > 0;
      if (!isAdmin) throw new Error("Acesso negado.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { decryptCredential, credentialAad } = await import("@/lib/proxy-credentials.server");
    const { data: rows } = await supabaseAdmin
      .from("proxy_credentials" as never)
      .select("supplier_proxy_id,ciphertext,iv")
      .eq("subscription_id", data.subscriptionId);
    const out = [] as { id: string; value: Record<string, string | number | null> }[];
    for (const r of (rows ?? []) as {
      supplier_proxy_id: string;
      ciphertext: string;
      iv: string;
    }[]) {
      out.push({
        id: r.supplier_proxy_id,
        value: JSON.parse(
          await decryptCredential(r, credentialAad(data.subscriptionId, r.supplier_proxy_id)),
        ),
      });
    }
    if (isAdmin)
      await supabaseAdmin.from("admin_audit_log").insert({
        ip: await requestIp(),
        actor_user_id: context.userId,
        action: "proxy_credentials.reveal",
        entity_type: "proxy_subscription",
        entity_id: data.subscriptionId,
        after_data: { count: out.length },
        reason: "leitura de credenciais",
      } as never);
    return out;
  });

/** Teste real de proxy: roda no servidor, só em proxies do próprio cliente; devolve IP de saída e tempo.
 *  Limite: 1 teste por pedido a cada 15 s e 20 por hora por conta. Dados de acesso não saem do servidor. */
export const testProxyConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        subscriptionId: z.string().uuid(),
        supplierProxyId: z.string().min(1).max(120).optional(),
        protocol: z.enum(["http", "socks5"]).default("http"),
      })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: sub } = await context.supabase
      .from("proxy_subscriptions")
      .select("id,owner_id,status,cycle_end,is_qa")
      .eq("id", data.subscriptionId)
      .maybeSingle();
    if (!sub || sub.owner_id !== context.userId) {
      const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
      const { data: roles } = await db
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .in("role", ["admin", "super_admin"]);
      if (!(roles ?? []).length) throw new Error("Acesso negado.");
    }
    if (!sub) throw new Error("Proxy não encontrada.");
    const testedAt = new Date().toISOString();
    const expired =
      sub.status === "expired" ||
      sub.status === "cancelled" ||
      (sub.cycle_end != null && new Date(sub.cycle_end).getTime() < Date.now());
    if (expired)
      return {
        testedAt,
        results: [],
        blocked: sub.status === "cancelled" ? ("cancelled" as const) : ("expired" as const),
      };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = (ms: number) => new Date(Date.now() - ms).toISOString();
    const [{ count: recentSub }, { count: recentHour }] = await Promise.all([
      supabaseAdmin
        .from("proxy_connection_tests" as never)
        .select("id", { count: "exact", head: true })
        .eq("subscription_id", sub.id)
        .gte("created_at", since(15_000)),
      supabaseAdmin
        .from("proxy_connection_tests" as never)
        .select("id", { count: "exact", head: true })
        .eq("owner_id", sub.owner_id)
        .gte("created_at", since(3_600_000)),
    ]);
    if ((recentSub ?? 0) > 0) return { testedAt, results: [], blocked: "rate_proxy" as const };
    if ((recentHour ?? 0) >= 20) return { testedAt, results: [], blocked: "rate_hour" as const };
    const { decryptCredential, credentialAad } = await import("@/lib/proxy-credentials.server");
    const { testProxy } = await import("@/lib/proxy-test.server");
    let q = supabaseAdmin
      .from("proxy_credentials" as never)
      .select("supplier_proxy_id,ciphertext,iv")
      .eq("subscription_id", sub.id);
    if (data.supplierProxyId) q = q.eq("supplier_proxy_id", data.supplierProxyId);
    const { data: rows } = await q.limit(10);
    const out = [] as ({ id: string } & Awaited<ReturnType<typeof testProxy>>)[];
    for (const r of (rows ?? []) as {
      supplier_proxy_id: string;
      ciphertext: string;
      iv: string;
    }[]) {
      try {
        const cred = JSON.parse(
          await decryptCredential(r, credentialAad(sub.id, r.supplier_proxy_id)),
        );
        out.push({ id: r.supplier_proxy_id, ...(await testProxy(cred, data.protocol)) });
      } catch {
        out.push({
          id: r.supplier_proxy_id,
          ok: false,
          code: "service",
          protocol: data.protocol,
          exitIp: null,
          latencyMs: null,
          error: "O serviço de teste falhou. Tente novamente.",
        });
      }
    }
    if (out.length) {
      await supabaseAdmin.from("proxy_connection_tests" as never).insert(
        out.map((t) => ({
          subscription_id: sub.id,
          owner_id: sub.owner_id,
          supplier_proxy_id: t.id,
          ok: t.ok,
          exit_ip: t.exitIp,
          latency_ms: t.latencyMs,
          error: t.error,
          protocol: t.protocol,
          error_code: t.code,
        })) as never,
      );
    }
    return { testedAt, results: out, blocked: null };
  });

/** Histórico de testes: leitura via RLS (dono ou Admin). */
export const listProxyConnectionTests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ subscriptionId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("proxy_connection_tests" as never)
      .select("id,supplier_proxy_id,ok,exit_ip,latency_ms,error,protocol,created_at")
      .eq("subscription_id", data.subscriptionId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error("Não foi possível carregar o histórico de testes.");
    return (rows ?? []) as unknown as {
      id: string;
      supplier_proxy_id: string;
      ok: boolean;
      exit_ip: string | null;
      latency_ms: number | null;
      error: string | null;
      protocol: string | null;
      created_at: string;
    }[];
  });
