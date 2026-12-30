/**
 * Camada de comunicação com o Sicoob PIX (somente servidor).
 *
 * O restante da loja (pedido, estoque, entrega) só conhece `sicoobPix`.
 * O "transporte" muda conforme SICOOB_ENV:
 *  - "sandbox" (padrão): chamada direta à Sandbox do Sicoob com client_id + token de teste
 *    (a Sandbox não exige certificado).
 *  - "production": chamada à ponte mTLS externa (SICOOB_BRIDGE_URL), assinada com
 *    HMAC (SICOOB_BRIDGE_SECRET). A ponte guarda o certificado, obtém o token OAuth
 *    e repassa a chamada ao Sicoob. Este servidor não consegue anexar certificado de cliente.
 * Nenhuma credencial sai deste arquivo nem é registrada em log.
 */
import { createHmac } from "crypto";

export type SicoobEnv = "sandbox" | "production";

export class SicoobError extends Error {
  constructor(
    message: string,
    public code: "not_configured" | "http" | "network" | "bad_response",
    public status?: number,
    public detail?: string,
  ) {
    super(message);
  }
}

export type SicoobCob = {
  txid: string;
  status: "ATIVA" | "CONCLUIDA" | "REMOVIDA_PELO_USUARIO_RECEBEDOR" | "REMOVIDA_PELO_PSP" | string;
  valor?: { original?: string };
  brcode?: string;
  pixCopiaECola?: string;
  pix?: Array<{ endToEndId?: string; valor?: string; horario?: string }>;
  calendario?: { criacao?: string; expiracao?: number };
};

export function sicoobEnv(): SicoobEnv {
  return process.env["SICOOB_ENV"] === "production" ? "production" : "sandbox";
}

export function sicoobConfigStatus() {
  const env = sicoobEnv();
  return {
    environment: env,
    pixKeyConfigured: Boolean(process.env["SICOOB_PIX_KEY"]),
    sandboxConfigured: Boolean(
      process.env["SICOOB_SANDBOX_CLIENT_ID"] && process.env["SICOOB_SANDBOX_TOKEN"],
    ),
    bridgeConfigured: Boolean(
      process.env["SICOOB_BRIDGE_URL"] && process.env["SICOOB_BRIDGE_SECRET"],
    ),
    webhookTokenConfigured: Boolean(process.env["SICOOB_WEBHOOK_TOKEN"]),
  };
}

type Method = "GET" | "PUT" | "POST" | "DELETE";

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      const j = JSON.parse(text) as {
        detail?: string;
        title?: string;
        message?: string;
        mensagens?: Array<{ mensagem?: string }>;
      };
      detail = j.detail ?? j.title ?? j.message ?? j.mensagens?.[0]?.mensagem ?? detail;
    } catch {
      /* texto */
    }
    throw new SicoobError(`Sicoob respondeu ${res.status}.`, "http", res.status, detail);
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new SicoobError("Resposta inválida do Sicoob.", "bad_response");
  }
}

/** Transporte Sandbox: direto, sem certificado. */
async function sandboxCall(method: Method, path: string, body?: unknown) {
  const clientId = process.env["SICOOB_SANDBOX_CLIENT_ID"];
  const token = process.env["SICOOB_SANDBOX_TOKEN"];
  if (!clientId || !token)
    throw new SicoobError("Sandbox do Sicoob não configurada.", "not_configured");
  const base =
    process.env["SICOOB_SANDBOX_BASE_URL"] ??
    "https://sandbox.sicoob.com.br/sicoob/sandbox/pix/api/v2";
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers: {
        client_id: clientId,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new SicoobError("Sem resposta da Sandbox do Sicoob.", "network");
  }
  return readJson(res);
}

/**
 * Transporte Produção: ponte mTLS externa, assinada com HMAC + carimbo de tempo.
 *
 * Contrato mínimo da ponte (serviço único, a hospedar quando o app Sicoob for APROVADO):
 *  - Recebe POST {SICOOB_BRIDGE_URL}/pix com corpo JSON { method, path, body }.
 *  - Cabeçalhos: X-Franco-Timestamp (epoch em segundos) e X-Franco-Signature
 *    (HMAC-SHA256 hex de `${timestamp}.${corpo}` com SICOOB_BRIDGE_SECRET).
 *  - A ponte DEVE rejeitar assinatura inválida ou carimbo com mais de 5 minutos.
 *  - A ponte anexa o certificado .pfx (mTLS), faz OAuth no Sicoob, executa
 *    `method path` na API Pix v2 de produção e devolve a resposta (status + JSON).
 *  - A ponte nunca persiste payload nem credenciais em log.
 */
async function bridgeCall(method: Method, path: string, body?: unknown) {
  const url = process.env["SICOOB_BRIDGE_URL"];
  const secret = process.env["SICOOB_BRIDGE_SECRET"];
  if (!url || !secret)
    throw new SicoobError("Ponte mTLS do Sicoob não configurada.", "not_configured");
  const payload = JSON.stringify({ method, path, body: body ?? null });
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
  let res: Response;
  try {
    res = await fetch(`${url.replace(/\/$/, "")}/pix`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Franco-Timestamp": ts,
        "X-Franco-Signature": signature,
      },
      body: payload,
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new SicoobError("Sem resposta da ponte do Sicoob.", "network");
  }
  return readJson(res);
}

/** O ambiente é escolhido por chamada: TESTE (Sandbox) e PRODUÇÃO (ponte) nunca se misturam. */
function call(env: SicoobEnv, method: Method, path: string, body?: unknown) {
  return env === "production" ? bridgeCall(method, path, body) : sandboxCall(method, path, body);
}

/**
 * Checkout real com Sicoob de produção. SICOOB_CHECKOUT_ENABLED:
 *  - "true"  → todos os clientes;
 *  - "admin" → só contas com acesso Admin (teste controlado);
 *  - outro/vazio → desligado (checkout continua no fluxo anterior).
 */
export type PixCheckoutMode = "all" | "admin" | "off";
export const PIX_MODE_SETTING_KEY = "payments.pix_checkout_mode";

/** Interruptor controlado pelo Admin (site_settings). Ausente → usa o valor de ambiente antigo. */
export async function pixModeFromSettings(): Promise<PixCheckoutMode | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("site_settings")
      .select("value")
      .eq("key", PIX_MODE_SETTING_KEY)
      .maybeSingle();
    const v = data?.value;
    return v === "all" || v === "admin" || v === "off" ? v : null;
  } catch {
    return null;
  }
}

export async function sicoobCheckoutMode(): Promise<PixCheckoutMode> {
  const bridge = Boolean(
    process.env["SICOOB_BRIDGE_URL"] &&
    process.env["SICOOB_BRIDGE_SECRET"] &&
    process.env["SICOOB_PIX_KEY"],
  );
  if (!bridge) return "off";
  const fromAdmin = await pixModeFromSettings();
  if (fromAdmin) return fromAdmin;
  const v = process.env["SICOOB_CHECKOUT_ENABLED"];
  return v === "true" ? "all" : v === "admin" ? "admin" : "off";
}

/** O cliente pode usar o PIX Sicoob de produção? (modo "admin" = só contas Admin/Super Admin). */
export async function sicoobCheckoutAllowed(context: { supabase: unknown; userId: string }) {
  const mode = await sicoobCheckoutMode();
  if (mode === "all") return true;
  if (mode === "off") return false;
  // userId já foi verificado pelo middleware de autenticação; has_role não é executável pelo papel autenticado.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .in("role", ["admin", "super_admin"]);
  return (data ?? []).length > 0;
}

/**
 * Cria (ou reaproveita) a cobrança PIX REAL de um pedido do próprio cliente no Sicoob de produção.
 * Única implementação usada por todos os pontos do checkout. Criar a cobrança NUNCA marca o pedido como pago.
 */
export async function createOrderCob(
  context: { supabase: unknown; userId: string },
  orderId: string,
) {
  // Pedido preso ao provedor que o criou: pedido Asaas nunca gera cobrança Sicoob.
  const { orderPixProvider, isBinanceOrder } = await import("@/lib/pix-provider.server");
  if (await isBinanceOrder(orderId)) throw new Error("Este pedido é pago pela Binance.");
  if ((await orderPixProvider(orderId)) === "asaas") {
    const { createOrderAsaasPix } = await import("@/lib/asaas-production.server");
    return createOrderAsaasPix(context, orderId);
  }
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const tA = Date.now();
  // Permissão e leitura do pedido em paralelo (antes eram sequenciais).
  const [allowed, { data: order }] = await Promise.all([
    sicoobCheckoutAllowed(context),
    db
      .from("orders")
      .select("id,order_number,user_id,status,total_cents,environment")
      .eq("id", orderId)
      .maybeSingle(),
  ]);
  console.log("sicoob-timing precheck ms", Date.now() - tA);
  if (!allowed) throw new Error("Pagamento por PIX ainda não está liberado.");
  if (!order || order.user_id !== context.userId) throw new Error("Pedido não encontrado.");
  if (order.environment !== "production") throw new Error("Este pedido não é de produção.");
  if (order.status !== "awaiting_payment" || order.total_cents <= 0)
    throw new Error("Este pedido não está aguardando pagamento.");
  const txid = txidForOrder(order.id);
  const reference = `sicoob:${txid}`;
  const { data: existing } = await db
    .from("payment_attempts")
    .select("id,status,amount_cents")
    .eq("external_reference", reference)
    .maybeSingle();
  if (existing && existing.status !== "pending")
    throw new Error("Esta cobrança não está mais ativa. Faça um novo pedido.");
  let insertedAttempt = false;
  try {
    let cob: SicoobCob;
    if (existing) cob = await sicoobPix.getCob("production", txid);
    else {
      // Registra a relação pedido ↔ txid ANTES de criar no Sicoob (o aviso automático sempre encontra o pedido).
      const ins = await db.from("payment_attempts").insert({
        order_id: order.id,
        method: "pix",
        amount_cents: order.total_cents,
        status: "pending",
        external_reference: reference,
        environment: "production",
      });
      insertedAttempt = !ins.error;
      if (ins.error) throw new Error("Não foi possível iniciar o pagamento.");
      const t0 = Date.now();
      cob = await sicoobPix.createCob("production", {
        txid,
        amountCents: order.total_cents,
        description: `Pedido #${order.order_number} - Franco Contingencia`,
        expiresInSeconds: ORDER_PIX_SECONDS,
      });
      const cobMs = Date.now() - t0;
      console.log("sicoob-timing createCob ms", cobMs);
      await db.from("order_events").insert({
        order_id: order.id,
        event_type: "payment_created",
        description: `Cobrança PIX Sicoob criada (aguardando pagamento). Pré-checagem ${t0 - tA} ms; Sicoob/ponte ${cobMs} ms. txid ${txid}.`,
      });
    }
    if (
      cob.txid !== txid ||
      Math.round(Number(cob.valor?.original ?? 0) * 100) !== order.total_cents
    )
      throw new Error("Cobrança divergente. Fale com o suporte.");
    const copyPaste = cobCopyPaste(cob);
    if (!copyPaste) throw new Error("O banco não devolveu o código PIX. Tente novamente.");
    const created = cob.calendario?.criacao ? Date.parse(cob.calendario.criacao) : Date.now();
    return {
      copyPaste,
      amountCents: order.total_cents,
      status: String(cob.status ?? ""),
      expiresAt: new Date(created + (cob.calendario?.expiracao ?? 3600) * 1000).toISOString(),
    };
  } catch (e) {
    if (e instanceof SicoobError) {
      console.error("sicoob-checkout", e.code, e.status);
      // Se a cobrança nunca chegou a ser criada no Sicoob, remove a tentativa registrada
      // para que o próximo clique em "Pagar com PIX" recomece do zero em vez de consultar
      // uma cobrança inexistente (que falharia para sempre).
      if (insertedAttempt)
        await db.from("payment_attempts").delete().eq("external_reference", reference);
      await db.from("order_events").insert({
        order_id: order.id,
        event_type: "payment_error",
        description: `Sicoob ${e.status ?? e.code}`,
      });
      throw new Error("Não foi possível gerar o PIX agora. Tente novamente em instantes.");
    }
    throw e;
  }
}

function pixKey() {
  const key = process.env["SICOOB_PIX_KEY"];
  if (!key) throw new SicoobError("Chave PIX não configurada.", "not_configured");
  return key;
}

const TXID_RE = /^[A-Za-z0-9]{26,35}$/;

/** txid PIX: 26–35 caracteres alfanuméricos. Derivado do pedido: único por pedido e estável (idempotente). */
export function txidForOrder(orderId: string) {
  return orderId.replace(/-/g, "").slice(0, 32);
}

export function cobCopyPaste(cob: SicoobCob) {
  return cob.pixCopiaECola ?? cob.brcode ?? null;
}

/** Valor efetivamente recebido em centavos (soma dos PIX da cobrança). */
export function cobReceivedCents(cob: SicoobCob) {
  return (cob.pix ?? []).reduce((s, p) => s + Math.round(Number(p.valor ?? 0) * 100), 0);
}

/** Expirada = passou criação + expiração (+30 s de folga para avisos atrasados). O Sicoob mantém "ATIVA" mesmo vencida. */
export function cobExpired(cob: SicoobCob, now = Date.now()) {
  const created = cob.calendario?.criacao ? Date.parse(cob.calendario.criacao) : NaN;
  const exp = cob.calendario?.expiracao;
  if (!Number.isFinite(created) || !exp) return false;
  return now > created + exp * 1000 + 30_000;
}

function keySegment() {
  const key = pixKey();
  return /^[A-Za-z0-9._:@+-]+$/.test(key) ? key : encodeURIComponent(key);
}

export const sicoobPix = {
  createCob: (
    env: SicoobEnv,
    input: { txid: string; amountCents: number; description: string; expiresInSeconds?: number },
  ) => {
    if (!TXID_RE.test(input.txid)) throw new SicoobError("txid inválido.", "bad_response");
    return call(env, "PUT", `/cob/${encodeURIComponent(input.txid)}`, {
      calendario: { expiracao: input.expiresInSeconds ?? 3600 },
      valor: { original: (input.amountCents / 100).toFixed(2) },
      chave: pixKey(),
      solicitacaoPagador: input.description.slice(0, 140),
    }) as Promise<SicoobCob>;
  },
  getCob: (env: SicoobEnv, txid: string) =>
    call(env, "GET", `/cob/${encodeURIComponent(txid)}`) as Promise<SicoobCob>,
  // A chave vai crua no caminho quando só tem caracteres seguros (e-mail, telefone, aleatória): a ponte recusa "%".
  getWebhook: (env: SicoobEnv) =>
    call(env, "GET", `/webhook/${keySegment()}`) as Promise<{ webhookUrl?: string }>,
  setWebhook: (env: SicoobEnv, webhookUrl: string) =>
    call(env, "PUT", `/webhook/${keySegment()}`, { webhookUrl }),
};

/**
 * Relê a cobrança no Sicoob (nunca confia no corpo do aviso), no MESMO ambiente em que foi criada.
 *  - CONCLUIDA + txid igual + valor igual → confirma: PAGO → baixa → entrega (idempotente no banco).
 *  - Removida ou expirada → cancela o pedido e devolve a reserva; nada é liberado.
 */
export async function applySicoobCob(
  txid: string,
  source: "webhook" | "auto" | "manual" | "system" = "system",
) {
  const tIn = Date.now();
  if (!TXID_RE.test(txid)) return { matched: false as const };
  if (txid.startsWith("P")) return applySicoobProxy(txid);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const reference = `sicoob:${txid}`;
  const { data: attempt } = await db
    .from("payment_attempts")
    .select("id,order_id,status,environment,amount_cents")
    .eq("external_reference", reference)
    .maybeSingle();
  if (!attempt) return applySicoobTopup(txid);
  if (source === "webhook")
    await db.from("order_events").insert({
      order_id: attempt.order_id,
      event_type: "webhook_received",
      description: `Aviso automático do Sicoob recebido (${attempt.status}).`,
    });
  if (attempt.status === "confirmed") {
    const { data, error } = await db.rpc("sicoob_retry_digital_delivery_service", {
      p_order_id: attempt.order_id,
      p_reference: reference,
    });
    if (error) throw new Error("Não foi possível retomar a entrega.");
    return {
      matched: true as const,
      result: data === "delivered" ? "delivered" : "already_confirmed",
    };
  }
  const env: SicoobEnv = attempt.environment === "production" ? "production" : "sandbox";
  const cob = await sicoobPix.getCob(env, txid);
  if (cob.txid !== txid) return { matched: true as const, result: "txid_mismatch" };
  if (cob.status === "CONCLUIDA") {
    if (Math.round(Number(cob.valor?.original ?? 0) * 100) !== attempt.amount_cents)
      return { matched: true as const, result: "amount_mismatch" };
    const received = cobReceivedCents(cob);
    const { data, error } = await db.rpc("pix_confirm_order_service", {
      _order_id: attempt.order_id,
      _reference: reference,
      _received_cents: received,
      _provider_status: `Sicoob ${env === "production" ? "PRODUÇÃO" : "TESTE"} ${cob.status}`,
    });
    if (error) throw new Error(error.message);
    const { error: deliveryError } = await db.rpc("sicoob_retry_digital_delivery_service", {
      p_order_id: attempt.order_id,
      p_reference: reference,
    });
    if (deliveryError) throw new Error("Pagamento confirmado; não foi possível retomar a entrega.");
    await import("./clonezin.server")
      .then((cz) => cz.fulfillSupplierOrder(db as never, attempt.order_id))
      .catch(() => null);
    const paidAt = (cob as { pix?: Array<{ horario?: string }> }).pix?.[0]?.horario ?? "?";
    if (String(data) !== "already_confirmed")
      await db.from("order_events").insert({
        order_id: attempt.order_id,
        event_type: "payment_detected",
        description:
          `Detectado por: ${source}. Pago no banco em ${paidAt}. Confirmação+entrega ${Date.now() - tIn} ms. Resultado: ${String(data)}.`.slice(
            0,
            300,
          ),
      });
    console.log("sicoob-timing detected", source, Date.now() - tIn, "ms");
    return { matched: true as const, result: String(data) };
  }
  const removed = cob.status.startsWith("REMOVIDA");
  if (attempt.status === "pending" && (removed || cobExpired(cob))) {
    const { data, error } = await db.rpc(
      "pix_cancel_order_service" as never,
      {
        _order_id: attempt.order_id,
        _reference: reference,
        _reason: removed ? `Sicoob ${cob.status}` : "Cobrança expirada",
      } as never,
    );
    if (error) throw new Error((error as { message: string }).message);
    return { matched: true as const, result: String(data) };
  }
  return { matched: true as const, result: `status:${cob.status}` };
}

/** txid da recarga de carteira: prefixo "W" + id da recarga (não colide com pedidos). */
export function txidForTopup(topupId: string) {
  return `W${topupId.replace(/-/g, "").slice(0, 32)}`;
}

/**
 * Recarga de carteira via Sicoob: relê a cobrança; CONCLUIDA + txid + valor iguais → em análise manual
 * (confirm_wallet_topup_service, idempotente). Vencida/removida → cancelada. Nunca credita saldo direto.
 */
export async function applySicoobTopup(txid: string) {
  if (!TXID_RE.test(txid)) return { matched: false as const };
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: topup } = await db
    .from("wallet_topups")
    .select("id,status,amount_cents,environment,provider")
    .eq("provider_payment_id", `sicoob:${txid}`)
    .maybeSingle();
  if (!topup || topup.provider !== "sicoob") return { matched: false as const };
  if (topup.status !== "pending") return { matched: true as const, result: topup.status };
  const env: SicoobEnv = topup.environment === "production" ? "production" : "sandbox";
  const cob = await sicoobPix.getCob(env, txid);
  if (cob.txid !== txid) return { matched: true as const, result: "txid_mismatch" };
  if (cob.status === "CONCLUIDA") {
    if (Math.round(Number(cob.valor?.original ?? 0) * 100) !== topup.amount_cents)
      return { matched: true as const, result: "amount_mismatch" };
    const { error } = await db.rpc("confirm_wallet_topup_service", {
      _topup_id: topup.id,
      _received_cents: cobReceivedCents(cob),
      _provider_status: `Sicoob ${cob.status}`,
    });
    if (error) throw new Error(error.message);
    return { matched: true as const, result: "awaiting_review" };
  }
  const removed = cob.status.startsWith("REMOVIDA");
  if (removed || cobExpired(cob)) {
    await db
      .from("wallet_topups")
      .update({
        status: "cancelled",
        failure_reason: removed ? `Sicoob ${cob.status}` : "Cobrança expirada",
      })
      .eq("id", topup.id)
      .eq("status", "pending");
    return { matched: true as const, result: "cancelled" };
  }
  return { matched: true as const, result: `status:${cob.status}` };
}

/**
 * Aquece a ponte de produção (servidor "acordado" + acesso ao banco em cache) sem criar cobrança.
 * Chamado ao abrir o checkout; nunca falha e espera no máximo `waitMs`.
 */
export async function warmSicoobBridge(waitMs = 1500) {
  if ((await sicoobCheckoutMode()) === "off") return;
  const t0 = Date.now();
  const warm = sicoobPix
    .getWebhook("production")
    .then(() => console.log("sicoob-timing warm ms", Date.now() - t0))
    .catch(() => undefined);
  await Promise.race([warm, new Promise((r) => setTimeout(r, waitMs))]);
}

/** Tempo para pagar o PIX de um pedido. Passou disso, o pedido é cancelado e o estoque volta. */
export const ORDER_PIX_SECONDS = 180;

/**
 * Devolve ao estoque pedidos com PIX vencido. Antes de cancelar, SEMPRE relê a cobrança no Sicoob:
 * se foi paga, confirma e entrega; se venceu, cancela e libera a reserva. Seguro para rodar a qualquer momento.
 */
export async function releaseExpiredPixOrders(limit = 5) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - (ORDER_PIX_SECONDS + 35) * 1000).toISOString();
  const { data } = await db
    .from("payment_attempts")
    .select("external_reference")
    .eq("method", "pix")
    .eq("status", "pending")
    .eq("environment", "production")
    .like("external_reference", "sicoob:%")
    .lt("created_at", cutoff)
    .order("created_at")
    .limit(limit);
  await Promise.all(
    (data ?? []).map(async (a) => {
      try {
        await applySicoobCob(String(a.external_reference).slice(7));
      } catch (e) {
        console.error("pix-release", e instanceof Error ? e.message.slice(0, 80) : "erro");
      }
    }),
  );
  try {
    const { expireAsaasProductionOrders } = await import("@/lib/asaas-production.server");
    await expireAsaasProductionOrders(limit);
  } catch (e) {
    console.error("asaas-release", e instanceof Error ? e.message.slice(0, 80) : "erro");
  }
  try {
    const { expireBinanceCharges } = await import("@/lib/binance.server");
    await expireBinanceCharges(limit);
  } catch (e) {
    console.error("binance-release", e instanceof Error ? e.message.slice(0, 80) : "erro");
  }
  await db.rpc("expire_inventory_reservations_service");
  await releaseExpiredProxyPix(limit);
}

/* ===================== PIX direto na compra de Proxy ===================== */

/** txid do PIX de Proxy: prefixo "P" + id da assinatura (não colide com pedidos nem recargas). */
export function txidForProxy(subscriptionId: string) {
  return `P${subscriptionId.replace(/-/g, "").slice(0, 32)}`;
}

/**
 * Cria (ou reaproveita) o PIX real de um pedido de Proxy do próprio cliente. Criar NUNCA marca como pago.
 * A referência fica no registro de entrega do pedido (proxy_fulfillments.payment_reference).
 */
export async function createProxyCob(
  context: { supabase: unknown; userId: string },
  subscriptionId: string,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { withProxyAdmission } = await import("./proxy-admission.server");
  return withProxyAdmission(supabaseAdmin, "pix", subscriptionId, () =>
    createProxyCobAdmitted(context, subscriptionId),
  );
}

async function createProxyCobAdmitted(
  context: { supabase: unknown; userId: string },
  subscriptionId: string,
) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const [allowed, { data: sub }] = await Promise.all([
    sicoobCheckoutAllowed(context),
    db
      .from("proxy_subscriptions")
      .select("id,number,owner_id,status,total_cents,is_qa")
      .eq("id", subscriptionId)
      .maybeSingle(),
  ]);
  if (!allowed) throw new Error("Pagamento por PIX ainda não está liberado.");
  if (!sub || sub.owner_id !== context.userId) throw new Error("Pedido não encontrado.");
  if (sub.is_qa) throw new Error("Pedido de teste não usa PIX real.");
  if (sub.status !== "awaiting_payment" || Number(sub.total_cents) <= 0)
    throw new Error("Este pedido não está aguardando pagamento.");
  const txid = txidForProxy(sub.id);
  const reference = `sicoob:${txid}`;
  const { data: fid, error: openErr } = await db.rpc(
    "proxy_fulfillment_open" as never,
    { p_subscription: sub.id, p_actor: context.userId } as never,
  );
  if (openErr || !fid) throw new Error("Não foi possível iniciar o pagamento.");
  const { data: f } = await db
    .from("proxy_fulfillments")
    .select("id,state,payment_method,payment_reference")
    .eq("id", fid as unknown as string)
    .maybeSingle();
  if (!f || f.state !== "awaiting_payment")
    throw new Error("Este pedido não está aguardando pagamento.");
  if (f.payment_reference && f.payment_reference !== reference)
    throw new Error("Este pedido já tem outra forma de pagamento.");
  const fresh = !f.payment_reference;
  if (fresh) {
    const up = await db
      .from("proxy_fulfillments")
      .update({
        payment_method: "pix",
        payment_reference: reference,
        updated_at: new Date().toISOString(),
      })
      .eq("id", f.id)
      .eq("state", "awaiting_payment")
      .is("payment_reference", null)
      .select("id");
    if (up.error || (up.data ?? []).length !== 1)
      throw new Error("Não foi possível iniciar o pagamento.");
  }
  try {
    const cob = fresh
      ? await sicoobPix.createCob("production", {
          txid,
          amountCents: Number(sub.total_cents),
          description: `Proxy PX-${String(sub.number).padStart(6, "0")} - Franco Contingencia`,
          expiresInSeconds: ORDER_PIX_SECONDS,
        })
      : await sicoobPix.getCob("production", txid);
    if (
      cob.txid !== txid ||
      Math.round(Number(cob.valor?.original ?? 0) * 100) !== Number(sub.total_cents)
    )
      throw new Error("Cobrança divergente. Fale com o suporte.");
    if (!fresh && (cob.status !== "ATIVA" || cobExpired(cob)))
      throw new Error("Este PIX venceu. Faça um novo pedido.");
    const copyPaste = cobCopyPaste(cob);
    if (!copyPaste) throw new Error("O banco não devolveu o código PIX. Tente novamente.");
    const created = cob.calendario?.criacao ? Date.parse(cob.calendario.criacao) : Date.now();
    return {
      copyPaste,
      amountCents: Number(sub.total_cents),
      expiresAt: new Date(
        created + (cob.calendario?.expiracao ?? ORDER_PIX_SECONDS) * 1000,
      ).toISOString(),
    };
  } catch (e) {
    if (e instanceof SicoobError) {
      console.error("sicoob-proxy", e.code, e.status);
      // Cobrança não chegou a existir: libera a referência para tentar de novo.
      if (fresh)
        await db
          .from("proxy_fulfillments")
          .update({ payment_method: null, payment_reference: null })
          .eq("id", f.id)
          .eq("state", "awaiting_payment");
      throw new Error("Não foi possível gerar o PIX agora. Tente novamente em instantes.");
    }
    throw e;
  }
}

/** Relê o PIX de Proxy no banco; pago com valor exato → confirma e entrega; vencido → cancela o pedido. */
export async function applySicoobProxy(txid: string) {
  if (!TXID_RE.test(txid)) return { matched: false as const };
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const reference = `sicoob:${txid}`;
  const { data: f } = await db
    .from("proxy_fulfillments")
    .select("id,subscription_id,state,amount_cents")
    .eq("payment_reference", reference)
    .maybeSingle();
  if (!f) return { matched: false as const };
  if (f.state !== "awaiting_payment")
    return { matched: true as const, result: "already_confirmed" };
  const cob = await sicoobPix.getCob("production", txid);
  if (cob.txid !== txid) return { matched: true as const, result: "txid_mismatch" };
  if (cob.status === "CONCLUIDA") {
    const received = cobReceivedCents(cob);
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
    return { matched: true as const, result: String(data) };
  }
  const removed = String(cob.status).startsWith("REMOVIDA");
  if (removed || cobExpired(cob)) {
    const { data } = await db.rpc(
      "proxy_pix_cancel_service" as never,
      {
        p_subscription: f.subscription_id,
        p_reference: reference,
        p_reason: removed ? `Sicoob ${cob.status}` : "PIX vencido",
      } as never,
    );
    return { matched: true as const, result: String(data) };
  }
  return { matched: true as const, result: `status:${cob.status}` };
}

/** Pedidos de Proxy com PIX vencido: relê no banco antes de cancelar (pago → entrega). */
export async function releaseExpiredProxyPix(limit = 5, createdAfter?: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - (ORDER_PIX_SECONDS + 35) * 1000).toISOString();
  const { data, error: relErr } = await db
    .from("proxy_fulfillments")
    .select("payment_reference")
    .eq("state", "awaiting_payment")
    .like("payment_reference", "sicoob:P%")
    .is("last_error_code", null)
    .lt("updated_at", cutoff)
    .gte("created_at", createdAfter ?? "1970-01-01T00:00:00Z")
    .limit(limit);
  if (relErr) console.error("proxy-pix-release", relErr.message.slice(0, 80));
  await Promise.all(
    (data ?? []).map(async (r) => {
      try {
        await applySicoobProxy(String(r.payment_reference).slice(7));
      } catch (e) {
        console.error("proxy-pix-release", e instanceof Error ? e.message.slice(0, 80) : "erro");
      }
    }),
  );
}
