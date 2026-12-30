import { parseClonezinProduct } from "./clonezin";

type ReadOptions = { gatewayKey: string; connectionKey: string; fetcher?: typeof fetch };

/**
 * Fornecedores por API com o mesmo formato (Clonezin, Shopclone): GET /api/product.php e POST /api/buy_product.
 * Cada produto da loja tem um fornecedor e um ID externo; a compra guardada evita recompra quando o estoque falha.
 */
export type SupplierConfig = {
  productId: number; // produto da loja
  connector: string; // id do conector no gateway
  envKey: string; // segredo da conexão
  externalId: number; // produto no fornecedor
  label: string; // nome usado em mensagens
  validate: (body: unknown, quantity: number) => { transactionId: string; units: string[] };
};

const GATEWAY = "https://connector-gateway.lovable.dev";

/**
 * Entrega genérica tolerante (decisão do dono, 29/10): se o fornecedor mandar em
 * outro formato, entrega exatamente o que veio em vez de travar a compra.
 * - `data` em lista: uma unidade por item; `data` em texto: uma unidade por linha.
 * - Sem `data` aproveitável: o corpo inteiro vira uma única unidade, para nada se perder.
 * - Só recusa quando o fornecedor responde erro (nada foi entregue).
 * Refino do formato fica para depois, com a resposta real em mãos.
 */
export function validateGenericUnits(value: unknown, _quantity: number) {
  const b = value as { status?: unknown; data?: unknown; trans_id?: unknown } | null;
  if (!b || b.status !== "success") throw new Error("Fornecedor recusou a compra.");
  let units: string[] = [];
  if (Array.isArray(b.data))
    units = b.data
      .map((u) =>
        typeof u === "string"
          ? u.trim()
          : u === null || u === undefined
            ? ""
            : String(JSON.stringify(u)),
      )
      .filter((u) => u);
  else if (typeof b.data === "string")
    units = b.data
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter((u) => u);
  if (!units.length) units = [JSON.stringify(value) ?? ""].filter((u) => u);
  const transactionId =
    typeof b.trans_id === "string" && b.trans_id.trim() ? b.trans_id.trim() : "";
  return { transactionId, units };
}

export const INSTAGRAM_PRODUCT_ID = 278;
export const PERFIL_ANTIGO_PRODUCT_ID = 279;

export const SUPPLIERS: Record<number, SupplierConfig> = {
  [INSTAGRAM_PRODUCT_ID]: {
    productId: INSTAGRAM_PRODUCT_ID,
    connector: "udc_clonezin",
    envKey: "UDC_CLONEZIN_API_KEY",
    externalId: 49250,
    label: "Clonezin",
    validate: validateGenericUnits,
  },
  [PERFIL_ANTIGO_PRODUCT_ID]: {
    productId: PERFIL_ANTIGO_PRODUCT_ID,
    connector: "udc_shopclone",
    envKey: "UDC_SHOPCLONE_API_KEY",
    externalId: 4302,
    label: "fornecedor",
    validate: validateGenericUnits,
  },
};
export const SUPPLIER_PRODUCT_IDS = Object.keys(SUPPLIERS).map(Number);

async function validateFor(cfg: SupplierConfig, body: unknown, quantity: number) {
  return cfg.validate(body, quantity);
}

/** Leitura do produto do fornecedor (GET, não gasta saldo). */
export async function readSupplierProduct(
  cfg: SupplierConfig,
  { gatewayKey, connectionKey, fetcher = fetch }: ReadOptions,
) {
  if (!gatewayKey || !connectionKey) throw new Error(`Conexão ${cfg.label} não configurada.`);
  let response: Response;
  try {
    response = await fetcher(
      `${GATEWAY}/${cfg.connector}/api/product.php?product=${cfg.externalId}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${gatewayKey}`,
          "X-Connection-Api-Key": connectionKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
        // O servidor publicado (workerd) rejeita redirect "error" antes de enviar; "manual" + !ok recusa redirecionamentos.
        redirect: "manual",
      },
    );
  } catch {
    throw new Error(`Não foi possível consultar o ${cfg.label}. Tente novamente.`);
  }
  // Never log provider bodies: they may reflect authentication or account credentials.
  if (!response.ok)
    throw new Error(`Consulta ${cfg.label} indisponível (HTTP ${response.status}).`);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(`Resposta inválida do ${cfg.label}.`);
  }
  if (cfg.productId === INSTAGRAM_PRODUCT_ID) return parseClonezinProduct(body);
  const p = body as { status?: string; product?: Array<{ id?: unknown; amount?: unknown }> } | null;
  const item = p?.status === "success" ? p.product?.[0] : undefined;
  if (
    !item ||
    item.id !== cfg.externalId ||
    typeof item.amount !== "number" ||
    !Number.isInteger(item.amount) ||
    item.amount < 0
  )
    throw new Error(`Resposta de produto inválida do ${cfg.label}.`);
  return { available: item.amount };
}

/** GET only until purchase authentication and durable fulfillment are approved and available. */
export async function readClonezinProduct(
  opts: ReadOptions,
): Promise<ReturnType<typeof parseClonezinProduct>> {
  return (await readSupplierProduct(SUPPLIERS[INSTAGRAM_PRODUCT_ID]!, opts)) as ReturnType<
    typeof parseClonezinProduct
  >;
}

/** Compra real no fornecedor (gasta saldo). Preserva o formato recebido. */
export async function buyClonezinUnits({
  gatewayKey,
  connectionKey,
  quantity,
  fetcher = fetch,
}: ReadOptions & { quantity: number }) {
  if (!gatewayKey || !connectionKey) throw new Error("Conexão Clonezin não configurada.");
  const body = await buyRawWith(SUPPLIERS[INSTAGRAM_PRODUCT_ID]!, quantity, {
    gatewayKey,
    connectionKey,
    fetcher,
  });
  const msg = body as { status?: string; msg?: string } | null;
  if (msg?.status && msg.status !== "success")
    throw new Error(
      `Fornecedor recusou a compra: ${String(msg.msg ?? "sem detalhe").slice(0, 120)}`,
    );
  return validateGenericUnits(body, quantity);
}

type AdminDb = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
const credsFor = (cfg: SupplierConfig) => ({
  gatewayKey: process.env["LOVABLE_API_KEY"] ?? "",
  connectionKey: process.env[cfg.envKey] ?? "",
});

async function availableUnits(db: AdminDb, productId: number) {
  const { count, error } = await db
    .from("inventory_items")
    .select("id", { count: "exact", head: true })
    .eq("product_id", productId)
    .eq("status", "available");
  if (error || count === null) throw new Error("Não foi possível contar o estoque local.");
  return count ?? 0;
}

/** Motivo fixo (sem corpo do fornecedor) para os registros das execuções periódicas. */
export type SupplierReadFailure =
  "missing_credentials" | "network" | `http_${number}` | "invalid_response";
export function classifySupplierReadError(error: unknown): SupplierReadFailure {
  const msg = error instanceof Error ? error.message : "";
  if (msg.includes("não configurada")) return "missing_credentials";
  const http = /HTTP (\d{3})/.exec(msg);
  if (http) return `http_${Number(http[1])}`;
  if (msg.includes("Não foi possível consultar")) return "network";
  return "invalid_response";
}

type SyncDetail = { stock: number } | { reason: SupplierReadFailure };
/** Falha na consulta nunca grava: o último estoque válido continua na vitrine. */
async function syncSupplierStockDetailed(
  db: AdminDb,
  productId: number,
  readOptions?: ReadOptions,
): Promise<SyncDetail | null> {
  const cfg = SUPPLIERS[productId];
  if (!cfg) return null;
  let supplier: number;
  try {
    supplier = (await readSupplierProduct(cfg, readOptions ?? credsFor(cfg))).available;
  } catch (error) {
    return { reason: classifySupplierReadError(error) };
  }
  const total = (await availableUnits(db, productId)) + supplier;
  const { error } = await db.from("products").update({ stock: total }).eq("id", productId);
  if (error) throw new Error("Não foi possível atualizar o estoque do fornecedor.");
  return { stock: total };
}

/** Estoque exibido = unidades já no estoque + quantidade disponível no fornecedor. */
export async function syncSupplierStock(db: AdminDb, productId: number, readOptions?: ReadOptions) {
  const detail = await syncSupplierStockDetailed(db, productId, readOptions);
  return detail && "stock" in detail ? detail.stock : null;
}
export const syncInstagramStock = (db: AdminDb) => syncSupplierStock(db, INSTAGRAM_PRODUCT_ID);
export type SupplierStockOutcome =
  | { productId: number; status: "updated"; stock: number }
  | { productId: number; status: "unavailable"; reason: SupplierReadFailure }
  | { productId: number; status: "failed" };

/** Somente leitura (GET) + gravação do total; nunca chama compra. */
export async function syncAllSupplierStock(db: AdminDb, readOptions?: ReadOptions) {
  const results: SupplierStockOutcome[] = [];
  for (const productId of SUPPLIER_PRODUCT_IDS) {
    try {
      const detail = await syncSupplierStockDetailed(db, productId, readOptions);
      if (!detail) continue;
      results.push(
        "stock" in detail
          ? { productId, status: "updated", stock: detail.stock }
          : { productId, status: "unavailable", reason: detail.reason },
      );
    } catch {
      results.push({ productId, status: "failed" });
    }
  }
  return results;
}

async function fingerprintOf(productId: number, value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${productId}:${value.trim()}`),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

type PurchaseRow = {
  id: string;
  transaction_id: string;
  quantity: number;
  units: unknown;
  actor: string | null;
  attempts: number;
};
export type PurchaseDeps = { buy?: (quantity: number) => Promise<unknown> };

async function buyRawWith(cfg: SupplierConfig, quantity: number, c: ReadOptions): Promise<unknown> {
  if (!c.gatewayKey || !c.connectionKey) throw new Error(`Conexão ${cfg.label} não configurada.`);
  // Clonezin documenta Amount/Coupon; Shopclone documenta amount/coupon.
  const form =
    cfg.productId === INSTAGRAM_PRODUCT_ID
      ? new URLSearchParams({
          action: "buyProduct",
          ID: String(cfg.externalId),
          Amount: String(quantity),
          Coupon: "",
        })
      : new URLSearchParams({
          action: "buyProduct",
          id: String(cfg.externalId),
          amount: String(quantity),
          coupon: "",
        });
  let response: Response;
  try {
    response = await (c.fetcher ?? fetch)(`${GATEWAY}/${cfg.connector}/api/buy_product`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${c.gatewayKey}`,
        "X-Connection-Api-Key": c.connectionKey,
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
      // O servidor publicado (workerd) rejeita redirect "error" antes de enviar; "manual" + !ok recusa redirecionamentos.
      redirect: "manual",
    });
  } catch {
    throw new Error("Não foi possível comprar no fornecedor. Tente novamente.");
  }
  if (!response.ok) throw new Error(`Compra no fornecedor indisponível (HTTP ${response.status}).`);
  try {
    return await response.json();
  } catch {
    throw new Error("Resposta inválida do fornecedor.");
  }
}

/** Guarda a compra antes de importar (3 tentativas). Sem isso, uma falha no estoque perderia as contas pagas. */
async function recordPurchase(
  db: AdminDb,
  cfg: SupplierConfig,
  body: unknown,
  quantity: number,
  actor: string,
): Promise<PurchaseRow> {
  const b = body as { status?: string; msg?: string; trans_id?: unknown } | null;
  if (b?.status && b.status !== "success")
    throw new Error(`Fornecedor recusou a compra: ${String(b.msg ?? "sem detalhe").slice(0, 120)}`);
  const raw =
    typeof b?.trans_id === "string" && b.trans_id.trim()
      ? b.trans_id.trim()
      : `sem-id-${crypto.randomUUID()}`;
  // Instagram mantém o ID cru (compras antigas); outros fornecedores levam prefixo para não colidir.
  const transactionId = cfg.productId === INSTAGRAM_PRODUCT_ID ? raw : `${cfg.connector}:${raw}`;
  let lastError = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await db
      .from("clonezin_purchases")
      .upsert(
        {
          transaction_id: transactionId,
          product_id: cfg.productId,
          quantity,
          units: body as never,
          actor,
        },
        { onConflict: "transaction_id", ignoreDuplicates: false },
      )
      .select("id,transaction_id,quantity,units,actor,attempts")
      .single();
    if (!error && data) return data as PurchaseRow;
    lastError = error?.message ?? "sem detalhe";
  }
  console.error("supplier-record-failed", transactionId, lastError);
  throw new Error(
    `Compra feita no fornecedor (transação ${transactionId}), mas não foi possível guardá-la. Avise o atendimento.`,
  );
}

/** Importa uma compra guardada. Idempotente: se as unidades já estão no estoque, só marca como importada. */
async function importPurchase(db: AdminDb, cfg: SupplierConfig, row: PurchaseRow): Promise<number> {
  try {
    const { units } = await validateFor(cfg, row.units, row.quantity);
    const prepared = [];
    for (const value of units)
      prepared.push({ value, fp: await fingerprintOf(cfg.productId, value) });
    const { data: existing } = await db
      .from("inventory_items")
      .select("fingerprint")
      .eq("product_id", cfg.productId)
      .in(
        "fingerprint",
        prepared.map((u) => u.fp),
      );
    const already = new Set(
      (existing ?? []).map((r) => (r as { fingerprint: string }).fingerprint),
    );
    const fresh = prepared.filter((u) => !already.has(u.fp));
    if (fresh.length) {
      const { error } = await db.rpc("import_inventory_batch_service", {
        p_actor: row.actor ?? "00000000-0000-0000-0000-000000000000",
        p_product: cfg.productId,
        p_label: `Fornecedor ${row.transaction_id}`,
        p_environment: "production",
        p_source: "api",
        p_units: fresh,
        p_skipped: prepared.length - fresh.length,
      });
      if (error) throw new Error(`estoque: ${error.message}`);
    }
    await db
      .from("clonezin_purchases")
      .update({
        status: "imported",
        imported_at: new Date().toISOString(),
        last_error: null,
        attempts: row.attempts + 1,
      })
      .eq("id", row.id);
    return fresh.length;
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 300) : "erro";
    await db
      .from("clonezin_purchases")
      .update({ last_error: msg, attempts: row.attempts + 1 })
      .eq("id", row.id);
    throw e;
  }
}

/** Reimporta compras já pagas que ficaram fora do estoque. Nunca chama o fornecedor. */
export async function recoverSupplierPurchases(
  db: AdminDb,
  productId: number,
): Promise<{ recovered: number; failed: number }> {
  const cfg = SUPPLIERS[productId];
  if (!cfg) return { recovered: 0, failed: 0 };
  const { data } = await db
    .from("clonezin_purchases")
    .select("id,transaction_id,quantity,units,actor,attempts")
    .eq("status", "bought")
    .eq("product_id", productId)
    .order("created_at")
    .limit(20);
  let recovered = 0,
    failed = 0;
  for (const row of (data ?? []) as PurchaseRow[]) {
    try {
      recovered += await importPurchase(db, cfg, row);
    } catch {
      failed++;
    }
  }
  return { recovered, failed };
}
export const recoverPendingPurchases = (db: AdminDb) =>
  recoverSupplierPurchases(db, INSTAGRAM_PRODUCT_ID);
export async function recoverAllSupplierPurchases(db: AdminDb) {
  for (const id of SUPPLIER_PRODUCT_IDS) await recoverSupplierPurchases(db, id).catch(() => null);
}

/** Compra N unidades, guarda a resposta e importa. Uma falha depois da compra fica guardada para recuperação. */
export async function buyAndStoreSupplier(
  db: AdminDb,
  productId: number,
  quantity: number,
  actor: string,
  deps: PurchaseDeps = {},
) {
  const cfg = SUPPLIERS[productId];
  if (!cfg) throw new Error("Produto sem fornecedor.");
  const body = await (deps.buy ?? ((q: number) => buyRawWith(cfg, q, credsFor(cfg))))(quantity);
  const row = await recordPurchase(db, cfg, body, quantity, actor);
  try {
    return await importPurchase(db, cfg, row);
  } catch {
    throw new Error(
      "Compra feita e guardada, mas ainda não entrou no estoque. O sistema tenta de novo sozinho, sem comprar outra vez.",
    );
  }
}
export const buyAndStoreInstagram = (
  db: AdminDb,
  quantity: number,
  actor: string,
  deps: PurchaseDeps = {},
) => buyAndStoreSupplier(db, INSTAGRAM_PRODUCT_ID, quantity, actor, deps);

/** Garante unidades reais no estoque antes da reserva: primeiro recupera compras guardadas, depois compra só o que faltar. */
export async function ensureSupplierUnits(
  db: AdminDb,
  productId: number,
  quantity: number,
  actor: string,
  deps: PurchaseDeps = {},
) {
  await recoverSupplierPurchases(db, productId);
  const missing = quantity - (await availableUnits(db, productId));
  if (missing <= 0) return 0;
  await buyAndStoreSupplier(db, productId, missing, actor, deps);
  return missing;
}
export const ensureInstagramUnits = (
  db: AdminDb,
  quantity: number,
  actor: string,
  deps: PurchaseDeps = {},
) => ensureSupplierUnits(db, INSTAGRAM_PRODUCT_ID, quantity, actor, deps);

/** PIX só pelo Sicoob: Instagram sempre; outros produtos de fornecedor conforme o interruptor do Admin. */
export const sicoobOnlySettingKey = (productId: number) => `payments.sicoob_only.${productId}`;
export async function sicoobOnlyFor(db: AdminDb, productIds: number[]) {
  if (productIds.includes(INSTAGRAM_PRODUCT_ID)) return true;
  const keys = productIds.filter((id) => SUPPLIERS[id]).map(sicoobOnlySettingKey);
  if (!keys.length) return false;
  const { data } = await db.from("site_settings").select("value").in("key", keys);
  return (data ?? []).some((r) => r.value === "true");
}

/** Pedidos criados a partir deste momento compram no fornecedor só depois do pagamento confirmado. */
export const SUPPLIER_AFTER_PAYMENT_CUTOFF = "2026-10-29T22:15:00Z";

/**
 * Pós-pagamento: compra no fornecedor só o que faltar para ESTE pedido, uma única vez por pedido/produto
 * (registro "claimed" antes de comprar). Se a compra ficar sem resposta clara, vai para revisão — nunca recompra.
 */
export async function fulfillSupplierOrder(
  db: AdminDb,
  orderId: string,
  deps: PurchaseDeps = {},
): Promise<string> {
  const { data: order } = await db
    .from("orders")
    .select("id,user_id,status,payment_status,environment,created_at")
    .eq("id", orderId)
    .maybeSingle();
  if (
    !order ||
    order.environment !== "production" ||
    order.payment_status !== "confirmed" ||
    !["paid", "awaiting_delivery", "processing"].includes(order.status)
  )
    return "skipped";
  if (order.created_at < SUPPLIER_AFTER_PAYMENT_CUTOFF) return "historical_skipped";
  const { data: items } = await db
    .from("order_items")
    .select("id,product_id,quantity")
    .eq("order_id", orderId);
  const supplierItems = (items ?? []).filter(
    (i) => i.product_id !== null && SUPPLIERS[i.product_id],
  );
  if (!supplierItems.length) return "no_supplier_items";
  let pending = false;
  for (const item of supplierItems) {
    const cfg = SUPPLIERS[item.product_id!]!;
    const { data: del } = await db
      .from("order_item_deliveries")
      .select("status")
      .eq("order_item_id", item.id)
      .maybeSingle();
    if (del?.status === "delivered") continue;
    const { count: held } = await db
      .from("inventory_reservations")
      .select("inventory_item_id,inventory_items!inner(product_id)", { count: "exact", head: true })
      .eq("order_id", orderId)
      .eq("status", "active")
      .eq("inventory_items.product_id", cfg.productId);
    if ((held ?? 0) < item.quantity) {
      const { data: existing } = await db
        .from("clonezin_purchases")
        .select("id,transaction_id,quantity,units,actor,attempts,status")
        .eq("order_id", orderId)
        .eq("product_id", cfg.productId)
        .maybeSingle();
      let row = existing as (PurchaseRow & { status: string }) | null;
      if (!row) {
        // The inventory import RPC requires an active inventory administrator,
        // not the customer who paid. Resolve that actor before spending anything.
        const { data: roles, error: rolesError } = await db
          .from("user_roles")
          .select("user_id")
          .eq("role", "super_admin");
        const adminIds = (roles ?? []).map((r) => r.user_id);
        if (rolesError || !adminIds.length) {
          pending = true;
          continue;
        }
        const { data: admins, error: adminsError } = await db
          .from("profiles")
          .select("user_id")
          .in("user_id", adminIds)
          .eq("account_status", "active")
          .order("user_id")
          .limit(1);
        const importActor = admins?.[0]?.user_id;
        if (adminsError || !importActor) {
          pending = true;
          continue;
        }
        const { data: claimed, error } = await db
          .from("clonezin_purchases")
          .insert({
            transaction_id: `claim:${orderId}:${cfg.productId}`,
            order_id: orderId,
            product_id: cfg.productId,
            quantity: item.quantity,
            status: "claimed",
            actor: importActor,
          })
          .select("id,transaction_id,quantity,units,actor,attempts,status")
          .single();
        if (error || !claimed) {
          pending = true;
          continue;
        } // outro processo já reservou a compra deste pedido
        let body: unknown;
        try {
          body = await (deps.buy ?? ((q: number) => buyRawWith(cfg, q, credsFor(cfg))))(
            item.quantity,
          );
        } catch (e) {
          await db
            .from("clonezin_purchases")
            .update({
              status: "review",
              last_error: (e instanceof Error ? e.message : "erro").slice(0, 300),
            })
            .eq("id", claimed.id);
          await db.from("order_events").insert({
            order_id: orderId,
            event_type: "supplier_review",
            description: "Compra no fornecedor sem confirmação — revisão manual, sem nova compra.",
          });
          return "review";
        }
        const b = body as { status?: string; msg?: string; trans_id?: unknown } | null;
        if (b?.status !== "success") {
          await db
            .from("clonezin_purchases")
            .update({
              status: "review",
              units: body as never,
              last_error: `Fornecedor recusou: ${String(b?.msg ?? "sem detalhe").slice(0, 120)}`,
            })
            .eq("id", claimed.id);
          await db.from("order_events").insert({
            order_id: orderId,
            event_type: "supplier_review",
            description: "Fornecedor recusou a compra — revisão manual.",
          });
          return "review";
        }
        const raw =
          typeof b.trans_id === "string" && b.trans_id.trim()
            ? b.trans_id.trim()
            : `sem-id-${crypto.randomUUID()}`;
        const tx = cfg.productId === INSTAGRAM_PRODUCT_ID ? raw : `${cfg.connector}:${raw}`;
        const { data: bought } = await db
          .from("clonezin_purchases")
          .update({ transaction_id: tx, units: body as never, status: "bought" })
          .eq("id", claimed.id)
          .select("id,transaction_id,quantity,units,actor,attempts,status")
          .single();
        row = (bought ?? { ...claimed, units: body, status: "bought" }) as PurchaseRow & {
          status: string;
        };
      }
      if (row.status === "claimed" || row.status === "review") {
        pending = true;
        continue;
      }
      if (row.status === "bought") {
        try {
          await importPurchase(db, cfg, row);
        } catch {
          pending = true;
          continue;
        }
      }
      const r = await db.rpc("reserve_inventory_items_service", {
        p_product_id: cfg.productId,
        p_quantity: item.quantity,
        p_order_id: orderId,
        p_minutes: 60 * 24 * 365,
      });
      if (r.error) {
        pending = true;
        continue;
      }
    }
    await db.rpc("deliver_inventory_item_service", {
      p_order_item_id: item.id,
      p_environment: "production",
    });
  }
  const { data: all } = await db.from("order_items").select("id").eq("order_id", orderId);
  const ids = (all ?? []).map((i) => i.id);
  const { count: done } = await db
    .from("order_item_deliveries")
    .select("id", { count: "exact", head: true })
    .in("order_item_id", ids)
    .eq("status", "delivered");
  if (ids.length && done === ids.length) {
    const { data: upd } = await db
      .from("orders")
      .update({ status: "delivered" })
      .eq("id", orderId)
      .in("status", ["paid", "awaiting_delivery", "processing"])
      .select("id");
    if (upd?.length)
      await db.from("order_events").insert({
        order_id: orderId,
        event_type: "delivered",
        to_status: "delivered",
        description: "Entrega automática concluída (fornecedor, após pagamento).",
      });
    return "delivered";
  }
  return pending ? "pending" : "awaiting_delivery";
}

/** Rotina de cada minuto: pedidos pagos com produto de fornecedor ainda sem entrega. */
export async function fulfillPaidSupplierOrders(db: AdminDb, limit = 10) {
  const { data } = await db
    .from("order_items")
    .select("order_id,orders!inner(status,payment_status,environment,created_at)")
    .in("product_id", SUPPLIER_PRODUCT_IDS)
    .eq("orders.payment_status", "confirmed")
    .eq("orders.environment", "production")
    .in("orders.status", ["paid", "awaiting_delivery", "processing"])
    .gte("orders.created_at", SUPPLIER_AFTER_PAYMENT_CUTOFF)
    .limit(limit);
  for (const id of new Set((data ?? []).map((r) => r.order_id)))
    await fulfillSupplierOrder(db, id).catch(() => null);
}
