import { blockEmail, blockFields, splitInventoryUnits } from "@/lib/inventory-blocks";
import {
  normalizeSpreadsheetText,
  parseFormattedText,
  validateGridRows,
  type ImportFormat,
} from "@/lib/inventory-format";
import { parseFormat } from "@/lib/customer-units";
import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

type Db = Awaited<ReturnType<typeof admin>>;

async function audit(
  db: Db,
  actor: string,
  action: string,
  entityId: string | null,
  after: unknown,
  reason?: string,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: "inventory",
    entity_id: entityId,
    before_data: null as never,
    after_data: after as never,
    reason: reason ?? null,
  });
}

/** Impressão digital estável do segredo: permite detectar duplicatas sem expor o conteúdo. */
async function fingerprint(productId: number, value: string) {
  const bytes = new TextEncoder().encode(`${productId}:${value.trim()}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function maskSecret(value: string) {
  const clean = value.trim();
  if (clean.length <= 4) return "••••";
  return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
}

const ITEM_STATUSES = [
  "available",
  "reserved",
  "sold",
  "disabled",
  "invalid",
  "blocked",
  "refunded",
] as const;
type ItemStatus = (typeof ITEM_STATUSES)[number];
const emptyCounts = (): Record<ItemStatus, number> => ({
  available: 0,
  reserved: 0,
  sold: 0,
  disabled: 0,
  invalid: 0,
  blocked: 0,
  refunded: 0,
});

/* ---------------- Painel de estoque ---------------- */

import { readPartnership } from "@/lib/product-attributes";

export const getInventoryOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "inventory:read");
    const [batches, items, products, movements, reservations] = await Promise.all([
      db
        .from("inventory_batches")
        .select("id,label,product_id,environment,status,source,created_at")
        .order("created_at", { ascending: false })
        .limit(300),
      db
        .from("inventory_items")
        .select("id,batch_id,product_id,status,reserved_until,delivered_at,created_at")
        .limit(20000),
      db
        .from("products")
        .select("id,name,active,delivery_type,platform,price_cents,gallery,attributes")
        .is("deleted_at", null)
        .order("name")
        .limit(500),
      db
        .from("inventory_movements")
        .select("id,inventory_item_id,product_id,from_status,to_status,reason,created_at,order_id")
        .order("created_at", { ascending: false })
        .limit(60),
      db
        .from("inventory_reservations")
        .select("id,status,expires_at")
        .eq("status", "active")
        .limit(5000),
    ]);
    if (batches.error || items.error || products.error || movements.error || reservations.error)
      throw new Error("Não foi possível carregar o estoque.");

    const byBatch = new Map<string, Record<ItemStatus, number>>();
    const byProduct = new Map<number, Record<ItemStatus, number>>();
    for (const item of items.data ?? []) {
      const status = (ITEM_STATUSES as readonly string[]).includes(item.status)
        ? (item.status as ItemStatus)
        : "disabled";
      const b = byBatch.get(item.batch_id) ?? emptyCounts();
      b[status] += 1;
      byBatch.set(item.batch_id, b);
      const p = byProduct.get(item.product_id) ?? emptyCounts();
      p[status] += 1;
      byProduct.set(item.product_id, p);
    }
    const now = Date.now();
    const expiredReservations = (reservations.data ?? []).filter(
      (r) => new Date(r.expires_at).getTime() < now,
    ).length;
    const totals = emptyCounts();
    for (const counts of byBatch.values())
      for (const key of ITEM_STATUSES) totals[key] += counts[key];

    const productRows = (products.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      active: p.active,
      deliveryType: p.delivery_type,
      platform: p.platform ?? null,
      priceCents: p.price_cents ?? 0,
      image: (p.gallery ?? []).find((g: string) => g.startsWith("https://")) ?? null,
      partnership: readPartnership(p.attributes),
      counts: byProduct.get(p.id) ?? emptyCounts(),
    }));
    const lowStock = productRows
      .filter((p) => p.deliveryType === "digital_stock" && p.active && p.counts.available <= 3)
      .sort((a, b) => a.counts.available - b.counts.available)
      .slice(0, 20);

    return {
      totals,
      expiredReservations,
      products: productRows,
      lowStock,
      batches: (batches.data ?? []).map((b) => ({
        ...b,
        counts: byBatch.get(b.id) ?? emptyCounts(),
      })),
      movements: movements.data ?? [],
    };
  });

/* ---------------- Importação validada ---------------- */

/** Formato confirmado do produto (apresentação/importação); sem confirmação do administrador não vale. */
async function getConfirmedFormat(db: Db, productId: number) {
  const { data: row, error } = await db
    .from("product_delivery_formats")
    .select("separator,unit_separator,unit_type,version,fields,confirmed")
    .eq("product_id", productId)
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar o formato das unidades.");
  const fmt = parseFormat(row);
  return fmt && fmt.confirmed ? fmt : null;
}

/** Marca unidades já existentes no estoque pela impressão digital (sem expor conteúdo). */
async function markInStock(db: Db, units: Array<{ fp: string; inStock: boolean }>) {
  const fps = [...new Set(units.map((u) => u.fp))];
  const known = new Set<string>();
  for (let i = 0; i < fps.length; i += 500) {
    const { data, error } = await db
      .from("inventory_items")
      .select("fingerprint")
      .in("fingerprint", fps.slice(i, i + 500));
    if (error) throw new Error("Não foi possível conferir o estoque existente.");
    for (const r of data ?? []) known.add(r.fingerprint as string);
  }
  for (const u of units) if (known.has(u.fp)) u.inStock = true;
}

/** Regra única de interpretação, usada pela prévia e pela importação. */
async function analyzeLot(db: Db, productId: number, raw: string) {
  const confirmed = await getConfirmedFormat(db, productId);
  // Texto no padrão do formato: vale para TODO produto com formato confirmado — unidades
  // separadas por uma linha em branco e campos pelo separador confirmado (ex.: ` - ` ou `|`).
  // O separador legado de unidades (ex.: `###`) continua aceito. Sem formato confirmado, fluxo antigo.
  if (confirmed) {
    const format: ImportFormat = {
      separator: confirmed.separator,
      unitSeparator: confirmed.unitSeparator ?? "",
      fields: confirmed.fields,
    };
    // Colagem de planilha (tabulação do Excel/Sheets): converte para o separador confirmado.
    const normalized = normalizeSpreadsheetText(raw, format);
    if (normalized.headerError)
      return {
        format: "formatted" as const,
        units: [],
        invalid: [{ line: normalized.headerError.item, reason: normalized.headerError.reason }],
      };
    return analyzeFormattedLot(db, productId, normalized.text, format);
  }
  const parsed = splitInventoryUnits(raw);
  const invalid: Array<{ line: number; reason: string }> = parsed.invalid.map((i) => ({
    line: i.item,
    reason: i.reason,
  }));
  const blocks = parsed.format === "blocks";
  const seen = new Set<string>();
  const units: Array<{
    value: string;
    fp: string;
    preview: string;
    dupInFile: boolean;
    inStock: boolean;
    email: string | null;
  }> = [];
  for (const [index, value] of parsed.units.entries()) {
    if (value.length > 4000) {
      invalid.push({ line: index + 1, reason: "Item muito longo (máx. 4000 caracteres)." });
      continue;
    }
    const email = blocks ? blockEmail(value) : null;
    // Blocos: duplicidade pelo e-mail (o nome do produto se repete em todos). Formato antigo: pela linha inteira.
    const fp = await fingerprint(productId, blocks && email ? `email:${email}` : value);
    const dupInFile = seen.has(fp);
    seen.add(fp);
    units.push({
      value,
      fp,
      email,
      dupInFile,
      inStock: false,
      preview: maskSecret(
        blocks ? `${blockFields(value)?.[0]?.value ?? ""} · ${email ?? ""}` : value,
      ),
    });
  }
  await markInStock(db, units);
  if (blocks) {
    const { data, error } = await db
      .from("inventory_items")
      .select("secret_payload")
      .eq("product_id", productId)
      .ilike("secret_payload->>value", "%E-mail:%")
      .limit(10000);
    if (error) throw new Error("Não foi possível conferir os e-mails já em estoque.");
    const emails = new Set(
      (data ?? [])
        .map((r) => {
          const v = (r.secret_payload as { value?: unknown } | null)?.value;
          return typeof v === "string" ? blockEmail(v) : null;
        })
        .filter(Boolean),
    );
    for (const u of units) if (u.email && emails.has(u.email)) u.inStock = true;
  }
  return { format: parsed.format, units, invalid };
}

/** Texto no padrão do formato confirmado: valida campos, links, IDs repetidos e ambiguidades; qualquer erro bloqueia o lote inteiro. */
async function analyzeFormattedLot(db: Db, productId: number, raw: string, format: ImportFormat) {
  const parsed = parseFormattedText(raw, format);
  const invalid: Array<{ line: number; reason: string }> = parsed.invalid.map((i) => ({
    line: i.item,
    reason: i.reason,
  }));
  const seen = new Set<string>();
  const units: Array<{
    value: string;
    fp: string;
    preview: string;
    dupInFile: boolean;
    inStock: boolean;
    email: string | null;
  }> = [];
  for (const [index, u] of parsed.units.entries()) {
    if (u.value.length > 4000) {
      invalid.push({ line: index + 1, reason: "Item muito longo (máx. 4000 caracteres)." });
      continue;
    }
    const fp = await fingerprint(productId, u.value);
    const dupInFile = seen.has(fp);
    seen.add(fp);
    units.push({
      value: u.value,
      fp,
      email: null,
      dupInFile,
      inStock: false,
      preview: maskSecret(u.cells[0] ?? u.value),
    });
  }
  await markInStock(db, units);
  return { format: "formatted" as const, units, invalid };
}

/** Grade: uma linha por unidade, uma coluna por campo do formato confirmado do produto exato. */
async function analyzeGrid(db: Db, productId: number, rows: string[][]) {
  const confirmed = await getConfirmedFormat(db, productId);
  if (!confirmed)
    throw new Error(
      'Este produto não tem formato confirmado. Configure em "Formato das unidades" ou use a importação por texto.',
    );
  const parsed = validateGridRows(rows, {
    separator: confirmed.separator,
    unitSeparator: confirmed.unitSeparator ?? "",
    fields: confirmed.fields,
  });
  const invalid: Array<{ line: number; reason: string }> = parsed.invalid.map((i) => ({
    line: i.item,
    reason: i.reason,
  }));
  const seen = new Set<string>();
  const units: Array<{
    value: string;
    fp: string;
    preview: string;
    dupInFile: boolean;
    inStock: boolean;
    email: string | null;
  }> = [];
  for (const [index, u] of parsed.units.entries()) {
    if (u.value.length > 4000) {
      invalid.push({
        line: index + 1,
        reason: `Unidade ${index + 1} muito longa (máx. 4000 caracteres por campo).`,
      });
      continue;
    }
    const fp = await fingerprint(productId, u.value);
    const dupInFile = seen.has(fp);
    seen.add(fp);
    units.push({
      value: u.value,
      fp,
      email: null,
      dupInFile,
      inStock: false,
      preview: maskSecret(u.cells[0] ?? u.value),
    });
  }
  await markInStock(db, units);
  return { units, invalid };
}

/** Bloqueia antes de gravar quando o ambiente escolhido não combina com o produto — evita o erro técnico do banco e explica a correção. */
async function assertEnvironmentMatches(
  db: Db,
  productId: number,
  environment: "production" | "sandbox",
) {
  const { data: product } = await db
    .from("products")
    .select("id,name,is_sandbox")
    .eq("id", productId)
    .maybeSingle();
  if (!product) throw new Error("Produto não encontrado.");
  const isSandbox = Boolean((product as { is_sandbox?: boolean }).is_sandbox);
  const name = (product as { name?: string }).name ?? `#${productId}`;
  if (isSandbox && environment !== "sandbox") {
    throw new Error(
      `O produto "${name}" é de teste (sandbox). Para cadastrar unidades nele, escolha o ambiente "Sandbox" no lote.`,
    );
  }
  if (!isSandbox && environment !== "production") {
    throw new Error(
      `O produto "${name}" é de produção (vendas reais) e não aceita lote em Sandbox. Para testar, cadastre as unidades em um produto de teste sandbox; para vender de verdade, escolha o ambiente "Produção" no lote.`,
    );
  }
}

/** Mesma regra de ambiente, para a prévia: devolve o motivo em vez de interromper, e a confirmação continua bloqueada. */
async function environmentProblem(
  db: Db,
  productId: number,
  environment: "production" | "sandbox" | undefined,
) {
  if (!environment) return null;
  try {
    await assertEnvironmentMatches(db, productId, environment);
    return null;
  } catch (e) {
    return {
      line: 0,
      reason: e instanceof Error ? e.message : "Ambiente do lote não combina com o produto.",
    };
  }
}

/** Grava o lote e as unidades de uma vez; erro em qualquer unidade aborta sem gravação parcial. */
async function insertBatch(
  db: Db,
  actor: string,
  data: {
    productId: number;
    label: string;
    environment: "production" | "sandbox";
    source: string;
    linkGeneratedOn?: string | undefined;
  },
  fresh: Array<{ value: string; fp: string }>,
  skipped: number,
) {
  const ip = await requestIp();
  const { data: result, error } = await db.rpc("import_inventory_batch_service", {
    p_actor: actor,
    p_product: data.productId,
    p_label: data.label,
    p_environment: data.environment,
    p_source: data.source,
    p_units: fresh,
    p_skipped: skipped,
    ...(ip ? { p_ip: ip } : {}),
  });
  if (error) throw new Error("Não foi possível importar o lote. Nenhuma unidade foi gravada.");
  const batch = z
    .object({ id: z.string().uuid(), imported: z.number().int().positive() })
    .parse(result);
  // Data em que os links de convite foram gerados: base do aviso de 25/30 dias (só avisa, não muda o estoque).
  if (data.linkGeneratedOn)
    await db
      .from("inventory_batches")
      .update({ link_generated_on: data.linkGeneratedOn })
      .eq("id", batch.id);
  return batch;
}

const importSchema = z.object({
  productId: z.number().int().positive(),
  raw: z.string().min(1).max(200000),
});

export const previewInventoryImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    importSchema.extend({ environment: z.enum(["production", "sandbox"]).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const lot = await analyzeLot(db, data.productId, data.raw);
    const envProblem = await environmentProblem(db, data.productId, data.environment);
    if (envProblem) lot.invalid.unshift(envProblem);
    if (!lot.units.length && !lot.invalid.length)
      throw new Error("Nenhuma unidade encontrada no conteúdo enviado.");
    const fresh = lot.units.filter((u) => !u.dupInFile);
    const valid = fresh.map((u) => ({ preview: u.preview }));
    const alreadyInStock = fresh.filter((u) => u.inStock).length;
    const duplicatesInFile = lot.units.filter((u) => u.dupInFile);
    const invalid = lot.invalid;
    const lines = lot.units.map((u) => u.value);
    return {
      totalLines: lines.filter(Boolean).length,
      importable: valid.length - alreadyInStock,
      duplicatesInFile: duplicatesInFile.length,
      alreadyInStock,
      invalid,
      sample: valid.slice(0, 10).map((v) => v.preview),
    };
  });

export const importInventoryBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    importSchema
      .extend({
        label: z.string().trim().min(2).max(120),
        environment: z.enum(["production", "sandbox"]),
        source: z.string().trim().min(2).max(80),
        linkGeneratedOn: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    await assertEnvironmentMatches(db, data.productId, data.environment);
    const lot = await analyzeLot(db, data.productId, data.raw);
    if (lot.invalid.length)
      throw new Error(
        `Lote recusado: ${lot.invalid.length} problema(s) nos itens. Corrija e confira a prévia antes de importar.`,
      );
    if (lot.units.length === 0) throw new Error("Nenhuma unidade válida para importar.");
    if (lot.units.length > 2000) throw new Error("Importe no máximo 2000 unidades por lote.");
    const prepared = lot.units
      .filter((u) => !u.dupInFile)
      .map((u) => ({ value: u.value, fp: u.fp, inStock: u.inStock }));
    const fresh = prepared.filter((p) => !p.inStock);
    if (fresh.length === 0) throw new Error("Todas as unidades enviadas já existem no estoque.");

    const result = await insertBatch(
      db,
      context.userId,
      data,
      fresh,
      prepared.length - fresh.length,
    );
    return { ...result, skipped: prepared.length - fresh.length };
  });

/* ---------------- Unidades ---------------- */

export const listBatchItems = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ batchId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:read");
    const { data: items, error } = await db
      .from("inventory_items")
      .select("id,status,reserved_until,delivered_at,created_at,sold_order_item_id")
      .eq("batch_id", data.batchId)
      .order("created_at")
      .limit(500);
    if (error) throw new Error("Não foi possível carregar as unidades do lote.");
    return { items: items ?? [] };
  });

export const setInventoryItemStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["available", "disabled", "invalid", "blocked", "refunded"]),
        reason: z.string().trim().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: item } = await db
      .from("inventory_items")
      .select("id,status,product_id,batch_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!item) throw new Error("Unidade não encontrada.");
    if (item.status === "sold") throw new Error("Unidades já entregues não podem mudar de estado.");
    const { error } = await db
      .from("inventory_items")
      .update({ status: data.status, reserved_until: null })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await db.from("inventory_movements").insert({
      inventory_item_id: item.id,
      product_id: item.product_id,
      batch_id: item.batch_id,
      from_status: item.status,
      to_status: data.status,
      actor_user_id: context.userId,
      reason: data.reason ?? "ajuste manual",
    });
    await audit(
      db,
      context.userId,
      "inventory.item.status",
      item.id,
      { from: item.status, to: data.status },
      data.reason,
    );
    return { ok: true };
  });

/** Exibição do segredo: exige permissão dedicada e é sempre auditada. */
export const revealInventoryItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:reveal");
    const { data: item } = await db
      .from("inventory_items")
      .select("id,secret_payload,status,product_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!item) throw new Error("Unidade não encontrada.");
    await audit(
      db,
      context.userId,
      "inventory.item.reveal",
      item.id,
      { productId: item.product_id, status: item.status },
      data.reason,
    );
    const payload = item.secret_payload as { value?: string } | null;
    return { value: typeof payload?.value === "string" ? payload.value : "" };
  });

/* ---------------- Reservas ---------------- */

export const releaseExpiredReservations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "inventory:write");
    const { data: released, error } = await db.rpc(
      "expire_inventory_reservations_service" as never,
    );
    if (error) throw new Error(error.message);
    const count = typeof released === "number" ? released : 0;
    if (count > 0)
      await audit(db, context.userId, "inventory.reservations.expire", null, { released: count });
    return { released: count };
  });

/* ---------------- Importação em grade (formato confirmado) ---------------- */

const gridSchema = z.object({
  productId: z.number().int().positive(),
  rows: z
    .array(z.array(z.string().max(4000)).max(20))
    .min(1)
    .max(2000),
});

/** Formato confirmado do produto para a grade de cadastro (nomes, ordem, obrigatórios, links). */
export const getInventoryImportFormat = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ productId: z.number().int().positive() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:read");
    const fmt = await getConfirmedFormat(db, data.productId);
    if (!fmt) return null;
    return {
      separator: fmt.separator,
      unitSeparator: fmt.unitSeparator ?? null,
      unitType: fmt.unitType ?? null,
      version: fmt.version ?? null,
      fields: fmt.fields.map((f) => ({
        label: f.label,
        required: f.required !== false,
        kind: f.kind ?? "text",
        protected: f.protected !== false,
      })),
    };
  });

/** Prévia da grade: mesma validação da importação, sem gravar nada. */
export const previewInventoryGridImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    gridSchema.extend({ environment: z.enum(["production", "sandbox"]).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const lot = await analyzeGrid(db, data.productId, data.rows);
    const envProblem = await environmentProblem(db, data.productId, data.environment);
    if (envProblem) lot.invalid.unshift(envProblem);
    if (!lot.units.length && !lot.invalid.length)
      throw new Error("Nenhuma unidade preenchida na grade.");
    const fresh = lot.units.filter((u) => !u.dupInFile);
    return {
      total: lot.units.length,
      importable: fresh.filter((u) => !u.inStock).length,
      duplicatesInFile: lot.units.filter((u) => u.dupInFile).length,
      alreadyInStock: fresh.filter((u) => u.inStock).length,
      invalid: lot.invalid,
      sample: fresh.slice(0, 10).map((u) => u.preview),
    };
  });

/** Importa a grade validada; qualquer problema bloqueia o lote inteiro (nada de gravação parcial). */
export const importInventoryGridBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    gridSchema
      .extend({
        label: z.string().trim().min(2).max(120),
        environment: z.enum(["production", "sandbox"]),
        source: z.string().trim().min(2).max(80),
        linkGeneratedOn: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    await assertEnvironmentMatches(db, data.productId, data.environment);
    const lot = await analyzeGrid(db, data.productId, data.rows);
    if (lot.invalid.length)
      throw new Error(
        `Lote recusado: ${lot.invalid.length} problema(s) nas unidades. Corrija e confira a prévia antes de importar. Nada foi gravado.`,
      );
    if (!lot.units.length) throw new Error("Nenhuma unidade válida para importar.");
    const prepared = lot.units.filter((u) => !u.dupInFile);
    const fresh = prepared.filter((p) => !p.inStock);
    if (fresh.length === 0) throw new Error("Todas as unidades enviadas já existem no estoque.");
    const result = await insertBatch(
      db,
      context.userId,
      data,
      fresh,
      prepared.length - fresh.length,
    );
    return { ...result, skipped: prepared.length - fresh.length };
  });

/* ---------------- Estoque do produto (tela única) ---------------- */

/**
 * Estoque de um produto, já legível: o Admin vê o conteúdo de cada item sem "Revelar".
 * Exige inventory:reveal (a mesma permissão de exibição) e registra cada abertura no histórico.
 */
export const readProductStock = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ productId: z.number().int().positive() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:reveal");
    const [{ data: items, error }, { data: batches }, { data: fmtRow }] = await Promise.all([
      db
        .from("inventory_items")
        .select("id,status,secret_payload,sold_order_item_id,batch_id,created_at")
        .eq("product_id", data.productId)
        .order("created_at", { ascending: false })
        .limit(5000),
      db
        .from("inventory_batches")
        .select("id,label,environment,created_at")
        .eq("product_id", data.productId)
        .order("created_at", { ascending: false }),
      db
        .from("product_delivery_formats")
        .select("separator,fields,confirmed,unit_separator,unit_type,version")
        .eq("product_id", data.productId)
        .maybeSingle(),
    ]);
    if (error) throw new Error("Não foi possível ler o estoque do produto.");
    const sold = [
      ...new Set((items ?? []).map((i) => i.sold_order_item_id).filter(Boolean)),
    ] as string[];
    const om = new Map<string, { order_id: string | null; orders: unknown }>();
    for (let i = 0; i < sold.length; i += 200) {
      const { data: ois } = await db
        .from("order_items")
        .select("id,order_id,orders(order_number)")
        .in("id", sold.slice(i, i + 200));
      for (const o of ois ?? []) om.set(o.id, o);
    }
    await audit(
      db,
      context.userId,
      "inventory.product.read",
      String(data.productId),
      { units: items?.length ?? 0 },
      "Leitura do estoque no Admin",
    );
    const units = (items ?? []).map((i) => {
      const p = i.secret_payload as { value?: unknown; credencial?: unknown } | null;
      const value =
        typeof p?.value === "string"
          ? p.value
          : typeof p?.credencial === "string"
            ? p.credencial
            : "";
      const oi = i.sold_order_item_id ? om.get(i.sold_order_item_id) : undefined;
      return {
        id: i.id,
        status: i.status,
        value,
        batchId: i.batch_id,
        orderId: oi?.order_id ?? null,
        orderNumber: (oi?.orders as { order_number?: number } | null)?.order_number ?? null,
        linked: !!i.sold_order_item_id,
      };
    });
    const count = (s: string) => units.filter((u) => u.status === s).length;
    return {
      format: parseFormat(fmtRow),
      units,
      batches: (batches ?? []).map((b) => ({
        id: b.id,
        label: b.label,
        environment: b.environment,
        createdAt: b.created_at,
        units: units.filter((u) => u.batchId === b.id).length,
      })),
      counts: {
        total: units.length,
        available: count("available"),
        reserved: count("reserved"),
        sold: count("sold"),
      },
    };
  });

/**
 * Adicionar itens colando o texto: "lines" = cada linha não vazia é um item; "single" = o texto inteiro é um item.
 * O lote é criado automaticamente (nome com data/hora) e o ambiente segue o produto (teste ou produção).
 * Produtos com formato confirmado continuam validando os campos de cada linha.
 */
export const addProductStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        productId: z.number().int().positive(),
        raw: z.string().max(400_000),
        mode: z.enum(["lines", "single"]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: product } = await db
      .from("products")
      .select("id,is_sandbox")
      .eq("id", data.productId)
      .maybeSingle();
    if (!product) throw new Error("Produto não encontrado.");
    const environment = (product as { is_sandbox?: boolean }).is_sandbox
      ? ("sandbox" as const)
      : ("production" as const);
    const label = `Estoque ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;
    const meta = { productId: data.productId, label, environment, source: "Colagem no Estoque" };
    if (data.mode === "single") {
      const value = data.raw.replace(/\r\n?/g, "\n").trim();
      if (!value) throw new Error("Cole o conteúdo do item.");
      if (value.length > 8000) throw new Error("Item muito longo (máx. 8000 caracteres).");
      const unit = { value, fp: await fingerprint(data.productId, value), inStock: false };
      await markInStock(db, [unit]);
      if (unit.inStock) throw new Error("Este item já existe no estoque.");
      const r = await insertBatch(db, context.userId, meta, [unit], 0);
      return { imported: r.imported, skipped: 0 };
    }
    const lines = data.raw
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) throw new Error("Cole pelo menos um item.");
    if (lines.length > 2000) throw new Error("Adicione no máximo 2000 itens por vez.");
    // Linha em branco entre as linhas: cada linha vira uma unidade também nos produtos com formato confirmado.
    const lot = await analyzeLot(db, data.productId, lines.join("\n\n"));
    if (lot.invalid.length)
      throw new Error(
        `Nada foi adicionado: ${lot.invalid
          .slice(0, 3)
          .map((i) => `item ${i.line}: ${i.reason}`)
          .join(" · ")}`,
      );
    const prepared = lot.units.filter((u) => !u.dupInFile);
    const fresh = prepared.filter((u) => !u.inStock);
    if (!fresh.length) throw new Error("Todos esses itens já existem no estoque.");
    const r = await insertBatch(db, context.userId, meta, fresh, prepared.length - fresh.length);
    return { imported: r.imported, skipped: lot.units.length - fresh.length };
  });

/** Instagram Franco (#278): compra N unidades no fornecedor e coloca no estoque; a entrega automática do site cuida do resto. */
export const restockInstagramFromSupplier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ quantity: z.number().int().min(1).max(200) }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { buyAndStoreInstagram, recoverPendingPurchases } = await import("@/lib/clonezin.server");
    await recoverPendingPurchases(db as never);
    const imported = await buyAndStoreInstagram(db as never, data.quantity, context.userId);
    const { syncInstagramStock } = await import("@/lib/clonezin.server");
    await syncInstagramStock(db as never).catch(() => null);
    return { imported };
  });

/** Produtos de fornecedor por API (ex.: Perfil Real Antigo #279): compra N unidades e coloca no estoque. */
export const restockSupplierProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        productId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(200),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const m = await import("@/lib/clonezin.server");
    if (!m.SUPPLIER_PRODUCT_IDS.includes(data.productId))
      throw new Error("Produto sem fornecedor.");
    await m.recoverSupplierPurchases(db as never, data.productId);
    const imported = await m.buyAndStoreSupplier(
      db as never,
      data.productId,
      data.quantity,
      context.userId,
    );
    await m.syncSupplierStock(db as never, data.productId).catch(() => null);
    return { imported };
  });

/** Atualiza o estoque exibido com o do fornecedor (só consulta, não compra). */
export const syncSupplierProductStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ productId: z.number().int().positive() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const m = await import("@/lib/clonezin.server");
    const total = await m.syncSupplierStock(db as never, data.productId);
    if (total === null) throw new Error("Não foi possível consultar o fornecedor agora.");
    return { total };
  });
