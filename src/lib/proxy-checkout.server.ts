// Regras do checkout de Proxy executadas só no servidor (cupom, saldo, entrega automática).
type Db = Awaited<ReturnType<typeof getDb>>;
export async function getDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export type CouponResult =
  { ok: true; code: string; discountCents: number; label: string } | { ok: false; reason: string };

/**
 * Regra da dona: cupom comum nunca vale na compra de Proxy, nem os marcados para "todos".
 * Só valem cupons criados exclusivamente para Proxy (grupo "proxy"), como o AMORIM5 pessoal.
 */
export const PROXY_ONLY_GROUP = "proxy";
export const PROXY_COUPON_BLOCKED_REASON = "Cupons não valem para Proxy.";

/** Valida um cupom real da tabela coupons para um subtotal de Proxy. */
export async function evaluateCoupon(
  db: Db,
  rawCode: string,
  subtotalCents: number,
  userId: string,
): Promise<CouponResult> {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, reason: "Informe o cupom." };
  const { data: c } = await db.from("coupons").select("*").ilike("code", code).maybeSingle();
  if (!c || !c.active) return { ok: false, reason: "Cupom inválido ou inativo." };
  const proxyOnly = ((c.eligibility_groups ?? []) as string[]).some(
    (g) => g.toLowerCase() === PROXY_ONLY_GROUP,
  );
  if (!proxyOnly) return { ok: false, reason: PROXY_COUPON_BLOCKED_REASON };
  if (c.restricted_user_id && c.restricted_user_id !== userId)
    return { ok: false, reason: "Este cupom não está disponível para esta conta." };
  const now = Date.now();
  if (c.starts_at && new Date(c.starts_at).getTime() > now)
    return { ok: false, reason: "Este cupom ainda não está valendo." };
  if (c.expires_at && new Date(c.expires_at).getTime() < now)
    return { ok: false, reason: "Este cupom expirou." };
  const groups = (c.eligibility_groups ?? []) as string[];
  if (groups.length && !groups.some((g) => ["proxy", "all", "todos"].includes(g.toLowerCase())))
    return { ok: false, reason: "Este cupom não vale para Proxy." };
  if (c.minimum_order_cents && subtotalCents < Number(c.minimum_order_cents))
    return {
      ok: false,
      reason: `Pedido mínimo para este cupom: R$ ${(Number(c.minimum_order_cents) / 100).toFixed(2).replace(".", ",")}.`,
    };
  const paid = ["provisioning", "active", "partial", "renewal_window", "provisioning_failed"];
  if (c.max_uses) {
    const { count } = await db
      .from("proxy_subscriptions")
      .select("id", { count: "exact", head: true })
      .ilike("coupon_code", code)
      .in("status", paid);
    if ((count ?? 0) >= c.max_uses) return { ok: false, reason: "Este cupom esgotou." };
  }
  if (c.max_uses_per_user) {
    const { count } = await db
      .from("proxy_subscriptions")
      .select("id", { count: "exact", head: true })
      .ilike("coupon_code", code)
      .eq("owner_id", userId)
      .in("status", paid);
    if ((count ?? 0) >= c.max_uses_per_user)
      return { ok: false, reason: "Você já usou este cupom." };
  }
  const kind = String(c.discount_kind).toLowerCase();
  let d = kind.startsWith("perc")
    ? Math.floor((subtotalCents * Number(c.discount_value)) / 10000)
    : Number(c.discount_value);
  if (c.maximum_discount_cents) d = Math.min(d, Number(c.maximum_discount_cents));
  d = Math.max(0, Math.min(d, subtotalCents));
  if (d <= 0) return { ok: false, reason: "Este cupom não gera desconto neste pedido." };
  return {
    ok: true,
    code,
    discountCents: d,
    label: kind.startsWith("perc")
      ? `${(Number(c.discount_value) / 100).toLocaleString("pt-BR")}%`
      : "valor fixo",
  };
}

/** Saldo real (ou de teste, para conta QA) do cliente. */
export async function walletBalance(db: Db, userId: string, env: "production" | "sandbox") {
  const { data } = await db
    .from("wallet_ledger")
    .select("real_balance_after_cents")
    .eq("user_id", userId)
    .eq("environment", env)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  return Number(data?.real_balance_after_cents ?? 0);
}

/**
 * Entrega automática após pagamento confirmado: autoriza, trava e compra no fornecedor uma única vez.
 * Pedidos de teste, plano sem vínculo ou interruptor do servidor desligado: fica para a equipe no Admin.
 */
export async function autoFulfill(
  db: Db,
  subscriptionId: string,
): Promise<"delivered" | "queued" | "failed"> {
  const { withProxyAdmission } = await import("./proxy-admission.server");
  return withProxyAdmission(
    db,
    "supplier",
    subscriptionId,
    () => autoFulfillAdmitted(db, subscriptionId),
    () => "queued" as const,
  );
}

async function autoFulfillAdmitted(
  db: Db,
  subscriptionId: string,
): Promise<"delivered" | "queued" | "failed"> {
  const { data: sub } = await db
    .from("proxy_subscriptions")
    .select("id,owner_id,status,plan_id,plan_snapshot,purpose_code,is_qa")
    .eq("id", subscriptionId)
    .maybeSingle();
  if (!sub || sub.is_qa || !sub.plan_id) return "queued";
  const { data: plan } = await db
    .from("proxy_plans")
    .select("supplier_slug,options")
    .eq("id", sub.plan_id)
    .maybeSingle();
  const { readMutationGate, orderInputFromConfig, MutationError } =
    await import("@/lib/proxybr-orders");
  // Vínculo com o fornecedor: coluna supplier_slug; fallback para options.supplier_info.supplier_slug
  // (planos antigos guardavam o slug só ali — foi a causa da PX-001016 ficar sem entrega).
  const supplierSlug =
    plan?.supplier_slug ??
    (plan?.options as { supplier_info?: { supplier_slug?: string } } | null)?.supplier_info
      ?.supplier_slug ??
    null;
  if (!supplierSlug || !readMutationGate(process.env).enabled) return "queued";
  const { data: f } = await db
    .from("proxy_fulfillments" as never)
    .select("id,state,attempt_count,supplier_order_uuid")
    .eq("subscription_id", subscriptionId)
    .maybeSingle();
  const fr = f as {
    id: string;
    state: string;
    attempt_count: number;
    supplier_order_uuid: string | null;
  } | null;
  if (!fr || fr.state !== "payment_confirmed" || fr.attempt_count > 0 || fr.supplier_order_uuid)
    return "queued";
  const { checkDeliveryFunctions, recordPreflightBlock } =
    await import("./proxy-delivery-preflight.server");
  const pre = await checkDeliveryFunctions(db as never);
  if (!pre.ok) {
    await recordPreflightBlock(db, fr.id, fr.state, pre);
    return "queued";
  }
  const { asKind } = await import("@/lib/proxy-pricing");
  const snap = (sub.plan_snapshot ?? {}) as {
    product_kind?: string;
    config?: Record<string, unknown>;
  };
  let payload: unknown;
  try {
    payload = orderInputFromConfig(
      asKind(snap.product_kind),
      supplierSlug,
      snap.config ?? {},
      sub.purpose_code,
    );
  } catch {
    return "queued";
  }
  const now = () => new Date().toISOString();
  const { data: up } = await db
    .from("proxy_fulfillments" as never)
    .update({ state: "purchase_authorized", request_payload: payload, updated_at: now() } as never)
    .eq("id", fr.id)
    .eq("state", "payment_confirmed")
    .select("id");
  if (!up || (up as unknown[]).length !== 1) return "queued";
  await db.from("proxy_fulfillment_events" as never).insert({
    fulfillment_id: fr.id,
    from_state: "payment_confirmed",
    to_state: "purchase_authorized",
    reason: "auto:checkout",
  } as never);
  const { data: claimed } = await db.rpc(
    "proxy_fulfillment_claim" as never,
    { p_id: fr.id } as never,
  );
  if (claimed !== true) return "queued";
  const { outcomeAfterAttempt, transition } = await import("@/lib/proxy-fulfillment");
  const { proxyBrOrdersFromEnv } = await import("@/lib/proxybr-orders.server");
  const client = await proxyBrOrdersFromEnv();
  let err: InstanceType<typeof MutationError> | null = null;
  let order: Awaited<ReturnType<typeof client.createOrder>> | null = null;
  try {
    order = await client.createOrder(payload as never, false);
  } catch (e) {
    err =
      e instanceof MutationError ? e : new MutationError("Falha inesperada.", "bad_response", true);
  }
  let to = transition("purchase_in_flight", outcomeAfterAttempt(err).action);
  if (order) {
    const { storeSupplierOrder } = await import("@/lib/proxy-sync.server");
    try {
      await storeSupplierOrder(
        db as never,
        { id: sub.id, owner_id: sub.owner_id, status: sub.status },
        order,
        "compra automática",
      );
      return "delivered"; // The transactional commit is the only successful finalizer.
    } catch {
      return "failed"; // Payment and claim preserved; never overwrite a pending recovery.
    }
  }
  if (!err) to = "indeterminate";
  await db
    .from("proxy_fulfillments" as never)
    .update({
      state: to,
      last_error_code: err?.code ?? "delivery_uncertain",
      last_error: err?.message ?? "Resultado não confirmado.",
      updated_at: now(),
    } as never)
    .eq("id", fr.id)
    .eq("state", "purchase_in_flight");
  await db.from("proxy_fulfillment_events" as never).insert({
    fulfillment_id: fr.id,
    from_state: "purchase_in_flight",
    to_state: to,
    reason: err?.code ?? "auto:ok",
  } as never);
  if (err) {
    await db
      .from("proxy_subscriptions")
      .update({ status: "provisioning_failed" })
      .eq("id", sub.id)
      .eq("status", "provisioning");
    await db.from("notifications").insert({
      user_id: sub.owner_id,
      title: "Pagamento recebido",
      body: "Sua proxy está sendo preparada pela equipe. Avisaremos quando estiver pronta.",
      kind: "proxy",
      link: `/dashboard/proxy/${sub.id}`,
    });
    return "failed";
  }
  return "failed";
}
