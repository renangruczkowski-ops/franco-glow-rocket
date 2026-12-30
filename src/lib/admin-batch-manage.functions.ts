import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { requestIp } from "@/lib/request-ip";
import { bmAssetId } from "@/lib/bm-asset-id";
import { blockEmail, blockFields, splitInventoryUnits } from "@/lib/inventory-blocks";
import { parseFormat } from "@/lib/customer-units";
import { classifyBatchRemoval, isFinalReservation } from "@/lib/batch-removal";
import { isRealPaidOrder } from "@/lib/finance-metrics";

/**
 * Gerenciar lotes (Controle interno): opera sobre as unidades REAIS do estoque, sem cópias.
 * Segredos (senha, chave 2FA, código temporário, conteúdo de linhas antigas) nunca saem daqui;
 * para vê-los use o mecanismo protegido e auditado `revealInventoryItem`.
 * Edição/remoção só para unidades disponíveis sem nenhum vínculo com pedido, reserva ou entrega.
 */
type Db = Awaited<ReturnType<typeof admin>>;
const SECRET = new Set(["Senha", "Chave de configuração do 2FA", "Código temporário"]);

async function audit(
  db: Db,
  actor: string,
  action: string,
  id: string,
  before: unknown,
  after: unknown,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: "inventory",
    entity_id: id,
    before_data: before as never,
    after_data: after as never,
  });
}
async function fingerprint(productId: number, value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${productId}:${value.trim()}`),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
const valueOf = (p: unknown) => {
  const o = p as Record<string, unknown> | null;
  const v = o && typeof o === "object" ? (o["value"] ?? o["credencial"]) : null;
  return typeof v === "string" ? v : "";
};
/** Campos públicos da unidade: segredos vêm só como "cadastrado"/"vazio". */
function publicFields(value: string) {
  const f = blockFields(value);
  if (!f)
    return {
      format: "lines" as const,
      fields: [] as Array<{ label: string; value: string | null; secret: boolean }>,
    };
  return {
    format: "blocks" as const,
    fields: f.map((x) => ({
      label: x.label,
      secret: SECRET.has(x.label),
      value: SECRET.has(x.label) ? null : x.value,
    })),
  };
}
/** Bloqueios de edição: qualquer vínculo com pedido, reserva ou entrega preserva a unidade. */
async function lockReason(
  db: Db,
  item: { id: string; status: string; sold_order_item_id: string | null },
) {
  if (item.status !== "available")
    return "Só unidades disponíveis podem ser editadas ou removidas.";
  if (item.sold_order_item_id) return "Unidade vinculada a um pedido.";
  const [{ count: r }, { count: d }] = await Promise.all([
    db
      .from("inventory_reservations")
      .select("id", { count: "exact", head: true })
      .eq("inventory_item_id", item.id),
    db
      .from("order_item_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("inventory_item_id", item.id),
  ]);
  if (r) return "Unidade já teve reserva para um pedido; o histórico é preservado.";
  if (d) return "Unidade já usada em uma entrega.";
  return null;
}

export const listManagedBatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "inventory:read");
    const [{ data: batches, error }, { data: products }, { data: items }, { data: formats }] =
      await Promise.all([
        db
          .from("inventory_batches")
          .select("id,label,product_id,status,environment,created_at")
          .order("created_at", { ascending: false }),
        db
          .from("products")
          .select("id,name,platform,active,visible,archived_at")
          .is("deleted_at", null),
        db.from("inventory_items").select("batch_id,status").limit(20000),
        db.from("product_delivery_formats").select("product_id,unit_type").eq("confirmed", true),
      ]);
    if (error) throw new Error("Não foi possível carregar os lotes.");
    const pm = new Map((products ?? []).map((p) => [p.id, p]));
    const tm = new Map((formats ?? []).map((f) => [f.product_id, f.unit_type]));
    const batchRows = (batches ?? []).map((b) => {
      const u = (items ?? []).filter((i) => i.batch_id === b.id);
      const p = pm.get(b.product_id);
      return {
        id: b.id,
        label: b.label,
        status: b.status,
        environment: b.environment,
        createdAt: b.created_at,
        productId: b.product_id,
        productName: p?.name ?? `#${b.product_id}`,
        platform: p?.platform ?? null,
        unitType: tm.get(b.product_id) ?? null,
        published: !!(p?.active && p?.visible),
        total: u.length,
        available: u.filter((i) => i.status === "available").length,
        sold: u.filter((i) => i.status === "sold").length,
      };
    });
    // Nível 1 da tela: um cartão por produto (vínculo real por product_id), mesmo sem lotes.
    const productIds = new Set([
      ...(products ?? []).map((p) => p.id),
      ...batchRows.map((b) => b.productId),
    ]);
    const productRows = [...productIds]
      .map((pid) => {
        const p = pm.get(pid);
        const bs = batchRows.filter((b) => b.productId === pid);
        return {
          id: pid,
          name: p?.name ?? `#${pid}`,
          platform: p?.platform ?? null,
          published: !!(p?.active && p?.visible),
          archived: !!p?.archived_at,
          batches: bs.length,
          total: bs.reduce((s, b) => s + b.total, 0),
          available: bs.reduce((s, b) => s + b.available, 0),
          sold: bs.reduce((s, b) => s + b.sold, 0),
        };
      })
      .sort(
        (a, b) =>
          b.batches - a.batches ||
          b.total - a.total ||
          String(a.name).localeCompare(String(b.name), "pt-BR"),
      );
    return { products: productRows, batches: batchRows };
  });

export const getManagedBatchUnits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ batchId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:read");
    const { data: items, error } = await db
      .from("inventory_items")
      .select("id,product_id,status,secret_payload,sold_order_item_id,delivered_at,created_at")
      .eq("batch_id", data.batchId)
      .order("created_at")
      .limit(5000);
    if (error) throw new Error("Não foi possível carregar as unidades.");
    // Identificação pela regra do produto: blocos antigos (ID Google) ou primeiro campo do formato confirmado (ex.: ID da BM) — nunca campos protegidos.
    const pid = items?.[0]?.product_id;
    const { data: fmtRow } =
      pid != null
        ? await db
            .from("product_delivery_formats")
            .select("separator,fields,confirmed")
            .eq("product_id", pid)
            .maybeSingle()
        : { data: null };
    const fmt = parseFormat(fmtRow);
    const formatIdent = (v: string) =>
      fmt?.confirmed &&
      fmt.fields[0]?.protected === false &&
      !v.includes("\n") &&
      v.includes(fmt.separator)
        ? v.split(fmt.separator)[0]!.trim()
        : null;
    const sold = [
      ...new Set((items ?? []).map((i) => i.sold_order_item_id).filter(Boolean)),
    ] as string[];
    const { data: ois } = sold.length
      ? await db.from("order_items").select("id,order_id,orders(order_number)").in("id", sold)
      : { data: [] as never[] };
    const om = new Map((ois ?? []).map((o) => [o.id, o]));
    return (items ?? []).map((i) => {
      const v = valueOf(i.secret_payload);
      const oi = i.sold_order_item_id ? om.get(i.sold_order_item_id) : undefined;
      return {
        id: i.id,
        status: i.status,
        ident:
          bmAssetId(v) ??
          blockFields(v)?.find((f) => f.label === "ID Google")?.value ??
          formatIdent(v),
        email: blockEmail(v) ? blockFields(v)!.find((f) => f.label === "E-mail")!.value : null,
        orderId: oi?.order_id ?? null,
        orderNumber: (oi?.orders as { order_number?: number } | null)?.order_number ?? null,
        createdAt: i.created_at,
        deliveredAt: i.delivered_at,
      };
    });
  });

export const getManagedUnit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:read");
    const { data: i } = await db
      .from("inventory_items")
      .select("id,status,secret_payload,sold_order_item_id,created_at,delivered_at")
      .eq("id", data.id)
      .maybeSingle();
    if (!i) throw new Error("Unidade não encontrada.");
    const lock = await lockReason(db, i);
    return {
      id: i.id,
      status: i.status,
      ...publicFields(valueOf(i.secret_payload)),
      editable: !lock,
      lockReason: lock,
      canDisable: i.status === "available",
    };
  });

export const updateManagedUnit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        fields: z
          .array(z.object({ label: z.string().max(80), value: z.string().max(4000).nullable() }))
          .max(20)
          .optional(),
        lineValue: z.string().max(8000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: i } = await db
      .from("inventory_items")
      .select("id,status,secret_payload,sold_order_item_id,product_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!i) throw new Error("Unidade não encontrada.");
    const lock = await lockReason(db, i);
    if (lock) throw new Error(lock);
    const old = valueOf(i.secret_payload);
    const cur = blockFields(old);
    let next: string;
    const changed: string[] = [];
    if (cur) {
      if (!data.fields) throw new Error("Campos não informados.");
      const m = new Map(data.fields.map((f) => [f.label, f.value]));
      const out = cur.map((f) => {
        const nv = m.get(f.label);
        if (nv == null || (SECRET.has(f.label) && nv === "")) return f; // vazio em segredo = manter
        if (nv !== f.value) changed.push(f.label);
        return { label: f.label, value: nv };
      });
      next = out.map((f) => `${f.label}: ${f.value}`).join("\n");
      const chk = splitInventoryUnits(next);
      if (chk.invalid.length || chk.units.length !== 1)
        throw new Error(
          `Conteúdo inválido: ${chk.invalid[0]?.reason ?? "o item deve continuar sendo um único bloco"}`,
        );
    } else {
      if (!data.lineValue?.trim()) throw new Error("Informe o novo conteúdo ou cancele.");
      next = data.lineValue.trim();
      if (next.includes("\n"))
        throw new Error("Unidades no formato antigo ocupam uma única linha.");
      if (next !== old) changed.push("Conteúdo da linha");
    }
    if (!changed.length) return { ok: true, changed };
    const fp = await fingerprint(i.product_id, next);
    const { data: dup } = await db
      .from("inventory_items")
      .select("id")
      .eq("fingerprint", fp)
      .neq("id", i.id)
      .maybeSingle();
    if (dup) throw new Error("Já existe outra unidade com exatamente este conteúdo.");
    const { data: upd, error } = await db
      .from("inventory_items")
      .update({ secret_payload: { value: next } as never, fingerprint: fp })
      .eq("id", i.id)
      .eq("status", "available")
      .is("sold_order_item_id", null)
      .select("id");
    if (error || !upd?.length)
      throw new Error("A unidade mudou de situação; recarregue e tente de novo.");
    await audit(db, context.userId, "inventory.item.edit", i.id, null, { changedFields: changed });
    return { ok: true, changed };
  });

export const removeManagedUnit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: i } = await db
      .from("inventory_items")
      .select("id,status,sold_order_item_id,product_id,batch_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!i) throw new Error("Unidade não encontrada.");
    const lock = await lockReason(db, i);
    if (lock) throw new Error(lock);
    const { data: del, error } = await db
      .from("inventory_items")
      .delete()
      .eq("id", i.id)
      .eq("status", "available")
      .is("sold_order_item_id", null)
      .select("id");
    if (error || !del?.length)
      throw new Error("Não foi possível remover: a unidade mudou de situação ou tem vínculo.");
    await audit(
      db,
      context.userId,
      "inventory.item.delete",
      i.id,
      { productId: i.product_id, batchId: i.batch_id, status: "available" },
      null,
    );
    return { ok: true };
  });

const chunks = <T>(arr: T[], n = 200) =>
  Array.from({ length: Math.ceil(arr.length / n) }, (_, k) => arr.slice(k * n, k * n + n));

/** Levanta o histórico do lote: unidades, reservas, entregas e pedidos ligados. */
async function batchRemovalState(db: Db, batchId: string) {
  const { data: b } = await db
    .from("inventory_batches")
    .select("id,label,product_id,status,environment")
    .eq("id", batchId)
    .maybeSingle();
  if (!b) throw new Error("Lote não encontrado.");
  const { data: items, error } = await db
    .from("inventory_items")
    .select("id,status,sold_order_item_id")
    .eq("batch_id", b.id)
    .limit(20000);
  if (error) throw new Error("Não foi possível ler as unidades do lote.");
  const list = items ?? [];
  const ids = list.map((i) => i.id);
  const reservations: Array<{ status: string; order_id: string | null }> = [];
  const deliveries: Array<{ status: string; order_item_id: string | null; has: boolean }> = [];
  for (const part of chunks(ids)) {
    const [r, d] = await Promise.all([
      db.from("inventory_reservations").select("status,order_id").in("inventory_item_id", part),
      db
        .from("order_item_deliveries")
        .select("status,order_item_id,secure_payload")
        .in("inventory_item_id", part),
    ]);
    if (r.error || d.error) throw new Error("Não foi possível verificar o histórico do lote.");
    reservations.push(...(r.data ?? []));
    deliveries.push(
      ...(d.data ?? []).map((x) => ({
        status: x.status,
        order_item_id: x.order_item_id,
        has: x.secure_payload != null,
      })),
    );
  }
  const orderItemIds = [
    ...new Set(
      [...list.map((i) => i.sold_order_item_id), ...deliveries.map((d) => d.order_item_id)].filter(
        Boolean,
      ) as string[],
    ),
  ];
  const orderIds = new Set(reservations.map((r) => r.order_id).filter(Boolean) as string[]);
  for (const part of chunks(orderItemIds)) {
    const { data: oi } = await db.from("order_items").select("order_id").in("id", part);
    for (const x of oi ?? []) if (x.order_id) orderIds.add(x.order_id);
  }
  const orders: Array<{
    id: string;
    environment: string | null;
    payment_status: string | null;
    status: string | null;
    benefit_snapshot: unknown;
  }> = [];
  for (const part of chunks([...orderIds])) {
    const { data: o } = await db
      .from("orders")
      .select("id,environment,payment_status,status,benefit_snapshot")
      .in("id", part);
    orders.push(...((o ?? []) as typeof orders));
  }
  const counts = {
    units: list.length,
    historyUnits: list.filter((i) => i.status !== "available" || i.sold_order_item_id).length,
    reservations: reservations.length,
    activeReservations: reservations.filter((r) => !isFinalReservation(r.status)).length,
    deliveries: deliveries.length,
    pendingDeliveries: deliveries.filter((d) => d.status !== "delivered" || !d.has).length,
    orders: orders.length,
    realOrders: orders.filter((o) => isRealPaidOrder({ ...o, created_at: "", total_cents: 0 }))
      .length,
  };
  return { b, ids, counts, ...classifyBatchRemoval(counts) };
}

/** Prévia da remoção de um lote inteiro: mostra o histórico ligado e o que ainda bloqueia. */
export const getManagedBatchRemoval = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ batchId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:read");
    const s = await batchRemovalState(db, data.batchId);
    return {
      id: s.b.id,
      label: s.b.label,
      productId: s.b.product_id,
      status: s.b.status,
      environment: s.b.environment,
      units: s.counts.units,
      removable: s.removable,
      blockers: s.blockers,
      hasHistory: s.hasHistory,
      history: s.history,
      realOrders: s.counts.realOrders,
    };
  });

/**
 * Remove um lote inteiro e suas unidades, inclusive com histórico (decisão do dono, com confirmação extra).
 * Pedidos e pagamentos não são tocados; as entregas mantêm a própria cópia dos dados e só perdem o vínculo
 * com a unidade apagada, então o comprador continua vendo o que recebeu.
 */
export const removeManagedBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ batchId: z.string().uuid(), confirmHistory: z.boolean().optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const s = await batchRemovalState(db, data.batchId);
    if (!s.removable)
      throw new Error(`Este lote ainda não pode ser apagado: ${s.blockers.join("; ")}.`);
    if (s.hasHistory && data.confirmHistory !== true)
      throw new Error("Confirme que deseja apagar o lote mesmo com histórico.");
    for (const part of chunks(s.ids)) {
      const { error } = await db
        .from("order_item_deliveries")
        .update({ inventory_item_id: null })
        .in("inventory_item_id", part);
      if (error)
        throw new Error("Não foi possível desligar as entregas das unidades; nada foi apagado.");
    }
    for (const part of chunks(s.ids)) {
      const { error } = await db
        .from("inventory_reservations")
        .delete()
        .in("inventory_item_id", part);
      if (error) throw new Error("Não foi possível remover as reservas antigas do lote.");
    }
    const { error: eMov } = await db.from("inventory_movements").delete().eq("batch_id", s.b.id);
    if (eMov) throw new Error("Não foi possível remover as movimentações do lote.");
    const { error: eItems } = await db.from("inventory_items").delete().eq("batch_id", s.b.id);
    if (eItems) throw new Error("Não foi possível remover as unidades do lote.");
    const { data: delB, error: eB } = await db
      .from("inventory_batches")
      .delete()
      .eq("id", s.b.id)
      .select("id");
    if (eB || !delB?.length)
      throw new Error("Não foi possível remover o lote; recarregue e tente de novo.");
    await audit(
      db,
      context.userId,
      "inventory.batch.delete",
      s.b.id,
      {
        productId: s.b.product_id,
        label: s.b.label,
        status: s.b.status,
        environment: s.b.environment,
        ...s.counts,
        forcedWithHistory: s.hasHistory,
      },
      null,
    );
    return { ok: true, unitsRemoved: s.counts.units };
  });

/** Editar o conteúdo de um item do Estoque (texto completo). Só itens disponíveis e sem vínculo com pedido, reserva ou entrega. */
export const editStockUnit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), value: z.string().max(8000) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: i } = await db
      .from("inventory_items")
      .select("id,status,secret_payload,sold_order_item_id,product_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!i) throw new Error("Item não encontrado.");
    const lock = await lockReason(db, i);
    if (lock) throw new Error(lock);
    const next = data.value.replace(/\r\n?/g, "\n").trim();
    if (!next)
      throw new Error("O item não pode ficar vazio. Para tirar do estoque, use a lixeira.");
    if (next === valueOf(i.secret_payload).trim()) return { ok: true, changed: false };
    const fp = await fingerprint(i.product_id, next);
    const { data: dup } = await db
      .from("inventory_items")
      .select("id")
      .eq("fingerprint", fp)
      .neq("id", i.id)
      .maybeSingle();
    if (dup) throw new Error("Já existe outro item com exatamente este conteúdo.");
    const { data: upd, error } = await db
      .from("inventory_items")
      .update({ secret_payload: { value: next } as never, fingerprint: fp })
      .eq("id", i.id)
      .eq("status", "available")
      .is("sold_order_item_id", null)
      .select("id");
    if (error || !upd?.length)
      throw new Error("O item mudou de situação; recarregue e tente de novo.");
    await audit(db, context.userId, "inventory.item.edit", i.id, null, {
      changedFields: ["Conteúdo"],
    });
    return { ok: true, changed: true };
  });
