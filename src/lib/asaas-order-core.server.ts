/**
 * Núcleo único das cobranças PIX Asaas de pedidos (sandbox e produção). Ambiente explícito em cfg;
 * cada tentativa fica presa ao provedor/ambiente que a criou pelo prefixo da referência.
 */
import { pixDeadlineState, paymentIsLate, ORDER_PIX_TTL_MS } from "@/lib/asaas-sandbox.server";

export const ASAAS_PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
export const ASAAS_DEAD = new Set([
  "OVERDUE",
  "REFUNDED",
  "REFUND_REQUESTED",
  "CHARGEBACK_REQUESTED",
  "DELETED",
]);

export type AsaasOrderPayment = {
  id: string;
  status: string;
  value: number;
  externalReference: string | null;
  deleted?: boolean;
  pixTransaction?: string | null;
};
export type AsaasOrderCfg = {
  environment: "sandbox" | "production";
  prefix: string;
  label: string;
  client: {
    getPayment(id: string): Promise<AsaasOrderPayment>;
    deletePayment(id: string): Promise<unknown>;
    paymentTime?(payment: AsaasOrderPayment): Promise<number | null>;
  };
};

/**
 * Aplica a situação real de uma cobrança Asaas SANDBOX vinculada a um pedido de teste.
 * Usada igualmente pelo webhook, pela consulta da tela e pela rotina automática de vencimento.
 * - Sempre relê na API; confere id, pedido (externalReference), valor e ambiente.
 * - Pago dentro do prazo (+ tolerância) e pedido aguardando → confirma e entrega (idempotente).
 * - Pago após o prazo → pedido cancelado e pagamento registrado para revisão manual, SEM entrega.
 * - Vencido e ainda pendente → apaga a cobrança no Asaas primeiro; só cancela o pedido depois que
 *   o Asaas confirmar que não aceita mais pagamento. Se falhar, tenta de novo na próxima rodada.
 * Confirmação e cancelamento travam o pedido no banco (FOR UPDATE), então nunca entregam duas vezes
 * nem liberam unidade já vendida.
 */
export async function applyAsaasOrderPayment(
  cfg: AsaasOrderCfg,
  paymentId: string,
  now = Date.now(),
): Promise<{ result: string; providerStatus?: string }> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const reference = `${cfg.prefix}${paymentId}`;
  const { data: att } = await db
    .from("payment_attempts")
    .select("id,order_id,amount_cents,environment,status,created_at,failure_reason")
    .eq("external_reference", reference)
    .maybeSingle();
  if (!att) return { result: "unknown_payment" };
  const { data: order } = await db
    .from("orders")
    .select("id,environment,status,total_cents")
    .eq("id", att.order_id)
    .single();
  if (att.environment !== cfg.environment || order?.environment !== cfg.environment)
    return { result: "environment_mismatch" };
  if (att.status === "confirmed") {
    if (cfg.environment === "production") {
      const retry = await db.rpc(
        "asaas_retry_digital_delivery_service" as never,
        { p_order_id: att.order_id, p_reference: reference } as never,
      );
      if (retry.error) throw new Error("Falha ao retomar entrega.");
    }
    return { result: "already_confirmed" };
  }
  const { expired, deadline } = pixDeadlineState(att.created_at, now);

  let p = await cfg.client.getPayment(paymentId);
  if (p.deleted && !ASAAS_PAID.has(p.status)) p = { ...p, status: "DELETED" };
  if (p.id !== paymentId || p.externalReference !== `order:${att.order_id}`)
    return { result: "reference_mismatch", providerStatus: p.status };

  if (!ASAAS_PAID.has(p.status) && expired && p.status === "PENDING") {
    try {
      await cfg.client.deletePayment(paymentId);
    } catch {
      /* relido abaixo */
    }
    try {
      p = await cfg.client.getPayment(paymentId);
    } catch {
      return { result: "expire_retry", providerStatus: p.status };
    }
    if (p.deleted) p = { ...p, status: ASAAS_PAID.has(p.status) ? p.status : "DELETED" };
    if (p.id !== paymentId || p.externalReference !== `order:${att.order_id}`)
      return { result: "reference_mismatch", providerStatus: p.status };
    if (p.status === "PENDING") return { result: "expire_retry", providerStatus: p.status };
  }

  if (ASAAS_PAID.has(p.status)) {
    const received = Math.round(p.value * 100);
    // Valor exato: diferente do cobrado (a mais ou a menos) nunca entrega; fica para revisão manual.
    if (
      received !== Number(att.amount_cents) ||
      (cfg.environment === "production" && received !== Number(order?.total_cents))
    ) {
      if (cfg.environment === "production") {
        const hold = await db.rpc("asaas_hold_payment_review_service", {
          p_order_id: att.order_id,
          p_reference: reference,
        });
        if (hold.error) throw new Error("Falha ao preservar unidades para revisão.");
      }
      await db
        .from("payment_attempts")
        .update({
          failure_reason: `Valor recebido ${received} ≠ cobrado ${att.amount_cents} (centavos) — revisão manual.`,
        })
        .eq("id", att.id);
      await db.from("order_events").insert({
        order_id: att.order_id,
        event_type: "payment_review",
        description: `${cfg.label}: valor recebido ${received} diferente do cobrado ${att.amount_cents} (centavos). Sem entrega.`,
      });
      return { result: "amount_mismatch", providerStatus: p.status };
    }
    // Prova persistida: o servidor releu a cobrança como paga ANTES do prazo (hora do banco).
    // Gravada antes de qualquer outra etapa, então sobrevive a falha e é reaproveitada no reenvio.
    if (now <= deadline) {
      await db.from("order_events").insert({
        order_id: att.order_id,
        event_type: "payment_observed_in_time",
        description: `Leitura autenticada no ${cfg.label}: ${p.status} antes do prazo.`,
      });
    }
    const { data: proof } = await db
      .from("order_events")
      .select("id")
      .eq("order_id", att.order_id)
      .eq("event_type", "payment_observed_in_time")
      .lte("created_at", new Date(deadline).toISOString())
      .limit(1);
    const transactionTime = cfg.client.paymentTime ? await cfg.client.paymentTime(p) : null;
    const validTransactionTime =
      transactionTime !== null &&
      transactionTime >= Date.parse(att.created_at) &&
      transactionTime <= deadline;
    const late = !proof?.length && !validTransactionTime && paymentIsLate({ deadline, now });
    if (late && cfg.environment === "production") {
      const review = await db.rpc(
        "asaas_hold_payment_review_service" as never,
        { p_order_id: att.order_id, p_reference: reference } as never,
      );
      if (review.error) throw new Error("Falha ao registrar revisão.");
      return { result: "late_manual_review", providerStatus: p.status };
    }
    if (late && order.status === "awaiting_payment") {
      const c = await db.rpc("pix_cancel_order_service", {
        _order_id: att.order_id,
        _reference: reference,
        _reason: "Pagamento não comprovado dentro dos 3 min — revisão manual",
      });
      if (c.error) throw new Error(c.error.message);
    }
    const { data, error } = await db.rpc("pix_confirm_order_service", {
      _order_id: att.order_id,
      _reference: reference,
      _received_cents: received,
      _provider_status: `${cfg.label} ${p.status}${late ? " (tardio)" : ""}`,
    });
    if (error) throw new Error(error.message);
    if (cfg.environment === "production" && data !== "order_not_awaiting") {
      const retry = await db.rpc(
        "asaas_retry_digital_delivery_service" as never,
        { p_order_id: att.order_id, p_reference: reference } as never,
      );
      if (retry.error) throw new Error("Falha ao concluir entrega.");
      await import("./clonezin.server")
        .then((cz) => cz.fulfillSupplierOrder(db as never, att.order_id))
        .catch(() => null);
    }
    return {
      result: data === "order_not_awaiting" ? "late_manual_review" : String(data),
      providerStatus: p.status,
    };
  }
  if (
    cfg.environment === "production" &&
    (att.failure_reason?.startsWith("Asaas: pagamento sem prova") ||
      att.failure_reason?.startsWith("Valor recebido"))
  )
    return { result: "late_manual_review", providerStatus: p.status };
  if (ASAAS_DEAD.has(p.status) || (expired && p.status !== "PENDING")) {
    const { data, error } = await db.rpc("pix_cancel_order_service", {
      _order_id: att.order_id,
      _reference: reference,
      _reason: expired ? "Cobrança expirada (3 min)" : `Asaas ${p.status}`,
    });
    if (error) throw new Error(error.message);
    return { result: String(data), providerStatus: p.status };
  }
  return { result: "pending", providerStatus: p.status };
}

/** Rotina automática: vence cobranças Asaas do ambiente com prazo esgotado. */
export async function expireAsaasOrders(cfg: AsaasOrderCfg, limit = 10) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - ORDER_PIX_TTL_MS).toISOString();
  const { data } = await db
    .from("payment_attempts")
    .select("external_reference")
    .eq("method", "pix")
    .eq("environment", cfg.environment)
    .eq("status", "pending")
    .like("external_reference", `${cfg.prefix}%`)
    .lt("created_at", cutoff)
    .order("created_at")
    .limit(limit);
  const out: Array<{ paymentId: string; result: string }> = [];
  for (const a of data ?? []) {
    const id = (a.external_reference ?? "").slice(cfg.prefix.length);
    try {
      out.push({ paymentId: id, result: (await applyAsaasOrderPayment(cfg, id)).result });
    } catch {
      out.push({ paymentId: id, result: "error" });
    }
  }
  return out;
}
