import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { requestIp } from "@/lib/request-ip";
import { bmAssetId } from "@/lib/bm-asset-id";
import { composeNotes, parsePastedUnits } from "@/lib/internal-batch-parse";

/**
 * Controle interno: anotações do Admin, separadas do estoque comercial.
 * Criar/editar/excluir aqui nunca altera inventory_items. A única ação que toca o estoque
 * é `disableLinkedUnit`, explícita e auditada.
 */
type Db = Awaited<ReturnType<typeof admin>>;
async function audit(
  db: Db,
  actor: string,
  action: string,
  id: string | null,
  before: unknown,
  after: unknown,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: "internal_control_record",
    entity_id: id,
    before_data: before as never,
    after_data: after as never,
  });
}

const fields = z.object({
  productId: z.number().int().positive().nullable(),
  name: z.string().trim().max(200),
  platform: z.string().trim().max(80).nullable(),
  identifier: z.string().trim().max(200).nullable(),
  batchLabel: z.string().trim().max(120).nullable(),
  status: z.enum(["stored", "review", "not_for_sale"]),
  notes: z.string().max(4000).nullable(),
});
const toRow = (d: z.infer<typeof fields>) => ({
  product_id: d.productId,
  name: d.name,
  platform: d.platform || null,
  identifier: d.identifier || null,
  batch_label: d.batchLabel || null,
  status: d.status,
  notes: d.notes || null,
});

export const listInternalControl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "inventory:read");
    const [{ data: recs, error }, { data: products }] = await Promise.all([
      db
        .from("internal_control_records")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(5000),
      db.from("products").select("id,name,platform").is("deleted_at", null).order("name"),
    ]);
    if (error) throw new Error("Não foi possível carregar o controle interno.");
    const itemIds = (recs ?? []).map((r) => r.inventory_item_id).filter(Boolean) as string[];
    const { data: items } = itemIds.length
      ? await db
          .from("inventory_items")
          .select("id,status,batch_id,sold_order_item_id,inventory_batches(label)")
          .in("id", itemIds)
      : { data: [] as never[] };
    const iMap = new Map((items ?? []).map((i) => [i.id, i]));
    const pMap = new Map((products ?? []).map((p) => [p.id, p.name]));
    return {
      products: (products ?? []).map((p) => ({ id: p.id, name: p.name, platform: p.platform })),
      rows: (recs ?? []).map((r) => {
        const it = r.inventory_item_id ? iMap.get(r.inventory_item_id) : undefined;
        return {
          id: r.id,
          productId: r.product_id,
          productName: r.product_id ? (pMap.get(r.product_id) ?? `#${r.product_id}`) : null,
          name: r.name,
          platform: r.platform,
          identifier: r.identifier,
          batchLabel: r.batch_label,
          status: r.status,
          notes: r.notes,
          archivedAt: r.archived_at,
          createdAt: r.created_at,
          linkedItemId: r.inventory_item_id,
          stockStatus: it?.status ?? null,
          stockBatch: (it?.inventory_batches as { label?: string } | null)?.label ?? null,
          linked: Boolean(r.inventory_item_id),
        };
      }),
    };
  });

export const createInternalControl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    fields.extend({ inventoryItemId: z.string().uuid().nullable().optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    if (!data.name && !data.identifier && !data.inventoryItemId)
      throw new Error("Informe ao menos nome ou identificação.");
    const row: Record<string, unknown> = { ...toRow(data), created_by: context.userId };
    if (data.inventoryItemId) {
      const { data: it } = await db
        .from("inventory_items")
        .select("id,product_id,secret_payload,inventory_batches(label)")
        .eq("id", data.inventoryItemId)
        .maybeSingle();
      if (!it) throw new Error("Unidade do estoque não encontrada.");
      const p = it.secret_payload as Record<string, unknown> | null;
      const v = p && typeof p === "object" ? (p["value"] ?? p["credencial"]) : null;
      row["inventory_item_id"] = it.id;
      row["product_id"] = it.product_id;
      row["batch_label"] = (it.inventory_batches as { label?: string } | null)?.label ?? null;
      row["identifier"] =
        data.identifier || (typeof v === "string" ? bmAssetId(v) : null) || it.id.slice(0, 8);
    }
    const { data: ins, error } = await db
      .from("internal_control_records")
      .insert(row as never)
      .select("id")
      .single();
    if (error)
      throw new Error(
        error.code === "23505"
          ? "Essa unidade já está vinculada ao controle interno."
          : "Não foi possível salvar o registro.",
      );
    await audit(db, context.userId, "internal_control.create", ins.id, null, {
      ...row,
      notes: undefined,
    });
    return { id: ins.id };
  });

export const updateInternalControl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => fields.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: before } = await db
      .from("internal_control_records")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) throw new Error("Registro não encontrado.");
    const patch = toRow(data);
    // Unidades vinculadas mantêm produto e lote da origem.
    if (before.inventory_item_id) {
      patch.product_id = before.product_id;
      patch.batch_label = before.batch_label;
    }
    const { error } = await db.from("internal_control_records").update(patch).eq("id", data.id);
    if (error) throw new Error("Não foi possível atualizar o registro.");
    await audit(
      db,
      context.userId,
      "internal_control.update",
      data.id,
      { status: before.status },
      { status: patch.status },
    );
    return { ok: true };
  });

/**
 * Cria UM lote interno com várias unidades (uma anotação por unidade, mesmo batch_label).
 * Não cria lote comercial nem inventory_items: nada vai à venda. Inserção única (tudo ou nada).
 */
export const createInternalBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        batchLabel: z.string().trim().min(1).max(120),
        productId: z.number().int().positive().nullable(),
        platform: z.string().trim().max(80).nullable(),
        status: z.enum(["stored", "review", "not_for_sale"]),
        text: z.string().max(200000),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { units, errors } = parsePastedUnits(data.text);
    const e0 = errors[0];
    if (e0) throw new Error(`Linha ${e0.line}: ${e0.reason}.`);
    if (!units.length) throw new Error("Cole ao menos uma unidade.");
    if (units.length > 500) throw new Error("Máximo de 500 unidades por lote.");
    const { count } = await db
      .from("internal_control_records")
      .select("id", { count: "exact", head: true })
      .ilike("batch_label", data.batchLabel)
      .is("archived_at", null);
    if (count) throw new Error("Já existe um lote interno com esse nome/código. Use outro nome.");
    const { data: dups } = await db
      .from("internal_control_records")
      .select("identifier")
      .in(
        "identifier",
        units.map((u) => u.code),
      )
      .is("archived_at", null);
    if (dups?.length) {
      const set = new Set(dups.map((d) => d.identifier));
      const u = units.find((x) => set.has(x.code))!;
      throw new Error(`Linha ${u.line}: código "${u.code}" já cadastrado no Controle interno.`);
    }
    const rows = units.map((u) => ({
      product_id: data.productId,
      platform: data.platform || null,
      batch_label: data.batchLabel,
      status: data.status,
      identifier: u.code,
      name: u.ident || u.code,
      notes: composeNotes(u),
      created_by: context.userId,
    }));
    const { data: ins, error } = await db
      .from("internal_control_records")
      .insert(rows as never)
      .select("id");
    if (error) throw new Error("Não foi possível salvar o lote.");
    await audit(db, context.userId, "internal_control.batch_create", null, null, {
      batchLabel: data.batchLabel,
      units: ins?.length ?? 0,
    });
    return { count: ins?.length ?? 0 };
  });

/** Exclui registros sem vínculo; registros vinculados são apenas arquivados (a unidade original fica intacta). */
export const removeInternalControl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: rec } = await db
      .from("internal_control_records")
      .select("id,inventory_item_id,name")
      .eq("id", data.id)
      .maybeSingle();
    if (!rec) throw new Error("Registro não encontrado.");
    if (rec.inventory_item_id) {
      const { error } = await db
        .from("internal_control_records")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", data.id);
      if (error) throw new Error("Não foi possível arquivar a anotação.");
      await audit(db, context.userId, "internal_control.archive", data.id, null, null);
      return { mode: "archived" as const };
    }
    const { error } = await db.from("internal_control_records").delete().eq("id", data.id);
    if (error) throw new Error("Não foi possível excluir o registro.");
    await audit(db, context.userId, "internal_control.delete", data.id, { name: rec.name }, null);
    return { mode: "deleted" as const };
  });

/** Ação explícita: desativa no estoque comercial uma unidade disponível vinculada. */
export const disableLinkedUnit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:write");
    const { data: rec } = await db
      .from("internal_control_records")
      .select("inventory_item_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!rec?.inventory_item_id) throw new Error("Registro sem unidade vinculada.");
    const { data: upd, error } = await db
      .from("inventory_items")
      .update({ status: "disabled" })
      .eq("id", rec.inventory_item_id)
      .eq("status", "available")
      .select("id");
    if (error) throw new Error("Não foi possível desativar a unidade.");
    if (!upd?.length) throw new Error("Só unidades disponíveis podem ser desativadas.");
    await audit(
      db,
      context.userId,
      "inventory.item.disable",
      rec.inventory_item_id,
      { status: "available" },
      { status: "disabled", via: "internal_control" },
    );
    return { ok: true };
  });

/** Busca unidades do estoque para vincular (sem conteúdo secreto). */
export const searchStockUnits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ term: z.string().trim().min(2).max(80) }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "inventory:read");
    const t = data.term.toLowerCase();
    const { data: batches } = await db
      .from("inventory_batches")
      .select("id,label,product_id,products(name)")
      .limit(2000);
    const matchB = (batches ?? []).filter(
      (b) =>
        b.label.toLowerCase().includes(t) ||
        ((b.products as { name?: string } | null)?.name ?? "").toLowerCase().includes(t),
    );
    if (!matchB.length) return [];
    const { data: items } = await db
      .from("inventory_items")
      .select("id,status,batch_id,secret_payload")
      .in(
        "batch_id",
        matchB.map((b) => b.id),
      )
      .limit(100);
    const bMap = new Map(matchB.map((b) => [b.id, b]));
    return (items ?? []).map((i) => {
      const p = i.secret_payload as Record<string, unknown> | null;
      const v = p && typeof p === "object" ? (p["value"] ?? p["credencial"]) : null;
      const b = bMap.get(i.batch_id!);
      return {
        id: i.id,
        status: i.status,
        batch: b?.label ?? "",
        product: (b?.products as { name?: string } | null)?.name ?? "",
        ident: (typeof v === "string" ? bmAssetId(v) : null) ?? i.id.slice(0, 8),
      };
    });
  });
