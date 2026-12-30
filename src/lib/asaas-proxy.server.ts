/**
 * PIX de PRODUÇÃO via Asaas para pedidos de Proxy (somente servidor).
 * Mesmo padrão do checkout da loja: a referência fica gravada no acompanhamento
 * (proxy_fulfillments.payment_reference) ANTES de chamar o Asaas, a confirmação só
 * acontece depois de reler o pagamento na API e a entrega automática roda uma única vez.
 * Referências antigas "sicoob:" continuam sendo conciliadas pelo módulo do Sicoob.
 */
import { ASAAS_DEAD, ASAAS_PAID } from "@/lib/asaas-order-core.server";
import { asaasProd, asaasProductionStatus } from "@/lib/asaas-production.server";
import { pixDeadlineState } from "@/lib/asaas-sandbox.server";

const PENDING_PREFIX = "asaas-pending:";
const REF_PREFIX = "asaas:";
const MIN_PIX_CENTS = 500;

export function proxyAsaasReference(paymentId: string) {
  return `${REF_PREFIX}${paymentId}`;
}

/** Cria (ou reaproveita) o PIX Asaas de um pedido de Proxy do próprio cliente. Criar NUNCA marca como pago. */
export async function createProxyAsaasPix(
  context: { supabase: unknown; userId: string },
  subscriptionId: string,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { withProxyAdmission } = await import("./proxy-admission.server");
  return withProxyAdmission(supabaseAdmin, "pix", subscriptionId, () =>
    createProxyAsaasPixAdmitted(context, subscriptionId),
  );
}

async function createProxyAsaasPixAdmitted(
  context: { supabase: unknown; userId: string },
  subscriptionId: string,
) {
  const configuration = asaasProductionStatus();
  if (!configuration.configured || !configuration.chargesEnabled)
    throw new Error("Pagamento por PIX ainda não está liberado.");
  const { checkoutPixAllowed } = await import("@/lib/pix-provider.server");
  if (!(await checkoutPixAllowed(context, "asaas")))
    throw new Error("Pagamento por PIX ainda não está liberado.");
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: sub } = await db
    .from("proxy_subscriptions")
    .select("id,number,owner_id,status,total_cents,is_qa")
    .eq("id", subscriptionId)
    .maybeSingle();
  if (!sub || sub.owner_id !== context.userId) throw new Error("Pedido não encontrado.");
  if (sub.is_qa) throw new Error("Pedido de teste não usa PIX real.");
  if (sub.status !== "awaiting_payment" || Number(sub.total_cents) <= 0)
    throw new Error("Este pedido não está aguardando pagamento.");
  if (Number(sub.total_cents) < MIN_PIX_CENTS)
    throw new Error("O valor mínimo para pagamento por PIX é R$ 5,00.");

  const { data: fid, error: openErr } = await db.rpc(
    "proxy_fulfillment_open" as never,
    { p_subscription: sub.id, p_actor: context.userId } as never,
  );
  if (openErr || !fid) throw new Error("Não foi possível iniciar o pagamento.");
  const { data: f } = await db
    .from("proxy_fulfillments")
    .select("id,state,payment_method,payment_reference,created_at")
    .eq("id", fid as unknown as string)
    .maybeSingle();
  if (!f || f.state !== "awaiting_payment")
    throw new Error("Este pedido não está aguardando pagamento.");
  const existing = String(f.payment_reference ?? "");
  if (existing.startsWith("sicoob:"))
    throw new Error(
      "Este pedido já tem um PIX do provedor anterior. Aguarde a conciliação ou fale com o suporte.",
    );

  const externalRef = `proxy:${sub.id}`;
  let paymentId: string;
  if (existing.startsWith(REF_PREFIX)) {
    paymentId = existing.slice(REF_PREFIX.length);
    const p = await asaasProd.getPayment(paymentId);
    if (
      p.deleted ||
      p.status !== "PENDING" ||
      p.externalReference !== externalRef ||
      Math.round(p.value * 100) !== Number(sub.total_cents)
    ) {
      throw new Error("Esta cobrança não está mais ativa. Faça um novo pedido.");
    }
  } else if (existing.startsWith(PENDING_PREFIX)) {
    // Criação anterior ficou indeterminada: procura a cobrança pelo pedido, nunca cria outra.
    const recovered = await asaasProd.findByExternalReference(externalRef);
    if (
      !recovered ||
      recovered.status !== "PENDING" ||
      recovered.deleted ||
      Math.round(recovered.value * 100) !== Number(sub.total_cents)
    ) {
      throw new Error("Criação indeterminada; aguarde a conciliação, sem gerar outra cobrança.");
    }
    const saved = await db
      .from("proxy_fulfillments")
      .update({
        payment_reference: proxyAsaasReference(recovered.id),
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", f.id)
      .eq("payment_reference", existing);
    if (saved.error) throw new Error("Não foi possível conciliar a cobrança.");
    paymentId = recovered.id;
  } else {
    const marker = `${PENDING_PREFIX}${sub.id}`;
    const up = await db
      .from("proxy_fulfillments")
      .update({
        payment_method: "pix",
        payment_reference: marker,
        updated_at: new Date().toISOString(),
      })
      .eq("id", f.id)
      .eq("state", "awaiting_payment")
      .is("payment_reference", null)
      .select("id");
    if (up.error || (up.data ?? []).length !== 1)
      throw new Error("O PIX deste pedido ainda está sendo gerado. Aguarde alguns segundos.");
    try {
      const [{ data: prof }, { data: ident }, { data: u }] = await Promise.all([
        db
          .from("profiles")
          .select("cpf,username,email")
          .eq("user_id", context.userId)
          .maybeSingle(),
        db
          .from("customer_identity")
          .select("person_type,company_name,cnpj")
          .eq("user_id", context.userId)
          .maybeSingle(),
        db.auth.admin.getUserById(context.userId),
      ]);
      const pj = ident?.person_type === "pj" && ident.cnpj;
      const doc = pj ? String(ident?.cnpj ?? "") : String(prof?.cpf ?? "");
      if (!doc) throw new Error("Dados de identificação ausentes.");
      const customer = await asaasProd.customer({
        userId: context.userId,
        name: (pj ? ident?.company_name : prof?.username) || "Cliente",
        cpfCnpj: doc,
        email: u?.user?.email ?? prof?.email ?? null,
      });
      let p;
      try {
        p = await asaasProd.createPix(
          customer,
          Number(sub.total_cents),
          externalRef,
          `Proxy PX-${String(sub.number).padStart(6, "0")} - Franco Contingencia`,
        );
      } catch (e) {
        const found = await asaasProd.findByExternalReference(externalRef).catch(() => null);
        if (!found) throw e;
        p = found;
      }
      if (
        Math.round(p.value * 100) !== Number(sub.total_cents) ||
        p.externalReference !== externalRef
      )
        throw new Error("Cobrança divergente.");
      const saved = await db
        .from("proxy_fulfillments")
        .update({
          payment_reference: proxyAsaasReference(p.id),
          updated_at: new Date().toISOString(),
        })
        .eq("id", f.id)
        .eq("payment_reference", marker);
      if (saved.error) throw new Error("Falha ao registrar cobrança; revisão necessária.");
      paymentId = p.id;
    } catch (e) {
      // Nunca remover uma criação ambígua: a nova tentativa não pode gerar outra cobrança.
      await db
        .from("proxy_fulfillments")
        .update({
          last_error:
            "Criação indeterminada; conciliar pelo pedido antes de qualquer nova cobrança.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", f.id)
        .eq("payment_reference", `${PENDING_PREFIX}${sub.id}`);
      throw new Error("Não foi possível gerar o PIX agora. Tente novamente em instantes.");
    }
  }

  const qr = await asaasProd.pixQrCode(paymentId);
  // O prazo corre da geração/reuso agora (a regra única de 3 minutos é a mesma da loja).
  const { deadline } = pixDeadlineState(new Date().toISOString());
  return {
    copyPaste: qr.payload,
    image: qr.encodedImage,
    amountCents: Number(sub.total_cents),
    status: "ATIVA",
    expiresAt: new Date(deadline).toISOString(),
  };
}

/**
 * Aplica a situação real de uma cobrança Asaas vinculada a um pedido de Proxy.
 * Sempre relê na API; confere pedido (externalReference) e valor exato.
 * Pago → confirma no banco e dispara a entrega automática (idempotente).
 * Vencido/removido → apaga a cobrança no Asaas antes de cancelar o pedido.
 */
export async function applyAsaasProxyPix(
  paymentId: string,
  now = Date.now(),
): Promise<{ matched: boolean; result?: string }> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const reference = proxyAsaasReference(paymentId);
  const { data: f } = await db
    .from("proxy_fulfillments")
    .select("id,subscription_id,state,amount_cents,created_at")
    .eq("payment_reference", reference)
    .maybeSingle();
  if (!f) return { matched: false };
  if (f.state !== "awaiting_payment") return { matched: true, result: "already_processed" };

  let p = await asaasProd.getPayment(paymentId);
  if (p.deleted && !ASAAS_PAID.has(p.status)) p = { ...p, status: "DELETED" };
  if (p.id !== paymentId || p.externalReference !== `proxy:${f.subscription_id}`)
    return { matched: true, result: "reference_mismatch" };

  const { expired } = pixDeadlineState(f.created_at ?? undefined, now);
  if (!ASAAS_PAID.has(p.status) && expired && p.status === "PENDING") {
    try {
      await asaasProd.deletePayment(paymentId);
    } catch {
      /* relido abaixo */
    }
    try {
      p = await asaasProd.getPayment(paymentId);
    } catch {
      return { matched: true, result: "expire_retry" };
    }
    if (p.deleted) p = { ...p, status: ASAAS_PAID.has(p.status) ? p.status : "DELETED" };
    if (p.id !== paymentId || p.externalReference !== `proxy:${f.subscription_id}`)
      return { matched: true, result: "reference_mismatch" };
    if (p.status === "PENDING") return { matched: true, result: "expire_retry" };
  }

  if (ASAAS_PAID.has(p.status)) {
    const received = Math.round(p.value * 100);
    // Valor exato: diferente do cobrado nunca entrega; fica para revisão manual.
    if (received !== Number(f.amount_cents)) {
      await db
        .from("proxy_fulfillments")
        .update({
          last_error: "Valor recebido divergente do cobrado — revisão manual.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", f.id)
        .eq("state", "awaiting_payment");
      return { matched: true, result: "amount_mismatch" };
    }
    const { data, error } = await db.rpc(
      "proxy_pix_confirm_service" as never,
      {
        p_subscription: f.subscription_id,
        p_reference: reference,
        p_received_cents: received,
      } as never,
    );
    if (error) throw new Error((error as { message: string }).message);
    if (String(data) === "confirmed") {
      const { autoFulfill } = await import("@/lib/proxy-checkout.server");
      try {
        await autoFulfill(db, f.subscription_id);
      } catch (e) {
        console.error("proxy-autofulfill", e instanceof Error ? e.message.slice(0, 80) : "erro");
      }
    }
    return { matched: true, result: String(data) };
  }

  if (ASAAS_DEAD.has(p.status)) {
    const { data } = await db.rpc(
      "proxy_pix_cancel_service" as never,
      {
        p_subscription: f.subscription_id,
        p_reference: reference,
        p_reason: `Asaas: ${p.status}`,
      } as never,
    );
    return { matched: true, result: String(data) };
  }
  return { matched: true, result: `status:${p.status}` };
}

/** Pedidos de Proxy com PIX Asaas vencido: relê na API antes de cancelar (pago → entrega). */
export async function releaseExpiredAsaasProxyPix(limit = 5, createdAfter?: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - 35_000).toISOString();
  const { data, error: relErr } = await db
    .from("proxy_fulfillments")
    .select("payment_reference,created_at")
    .eq("state", "awaiting_payment")
    .like("payment_reference", "asaas:%")
    .is("last_error_code", null)
    .lt("updated_at", cutoff)
    .gte("created_at", createdAfter ?? "1970-01-01T00:00:00Z")
    .limit(limit);
  if (relErr) {
    console.error("proxy-pix-release-asaas", relErr.message.slice(0, 80));
    return;
  }
  await Promise.all(
    (data ?? []).map(async (r) => {
      const { expired } = pixDeadlineState(r.created_at ?? undefined);
      if (!expired) return;
      try {
        await applyAsaasProxyPix(String(r.payment_reference).slice(REF_PREFIX.length));
      } catch (e) {
        console.error(
          "proxy-pix-release-asaas",
          e instanceof Error ? e.message.slice(0, 80) : "erro",
        );
      }
    }),
  );
}
