import { notionBmReviewReasons, notionBmSaleMode } from "./notion-bm-eligibility";
import { slugify } from "./bm-stock";

type Db = { from: (table: string) => any };

/** Stable Notion ID + unique index make retries converge without republishing. */
export async function moveEligibleNotionBm(db: Db, notionPageId: string, actorId: string | null) {
  const { data: item, error: readError } = await db
    .from("notion_sync_items")
    .select("*")
    .eq("notion_page_id", notionPageId)
    .maybeSingle();
  if (readError) throw new Error(`Falha ao ler o item: ${readError.message}`);
  if (!item) throw new Error("Item sincronizado não encontrado.");
  if (item.moved_bm_stock_id) return { moved: false, reasons: [] as string[] };
  const reasons = notionBmReviewReasons(item);
  if (reasons.length) return { moved: false, reasons };
  const { data: existing, error: existingError } = await db
    .from("bm_stock")
    .select("id")
    .eq("notion_page_id", notionPageId)
    .maybeSingle();
  if (existingError) throw new Error(`Falha ao conferir vínculo: ${existingError.message}`);
  let stockId: string | undefined = existing?.id;
  if (!stockId) {
    const { data: created, error } = await db
      .from("bm_stock")
      .insert({
        title: item.title,
        slug: `${slugify(item.title)}-${notionPageId.slice(0, 8)}`,
        category: item.category,
        price_cents: item.price_cents,
        info: item.info ?? "",
        status: "published",
        visible: true,
        asset_type: "meta_ads",
        sale_mode: notionBmSaleMode(item),
        notion_page_id: notionPageId,
        notion_synced_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error) {
      if (error.code !== "23505") throw new Error(`Falha ao criar BM: ${error.message}`);
      const retry = await db
        .from("bm_stock")
        .select("id")
        .eq("notion_page_id", notionPageId)
        .maybeSingle();
      if (retry.error || !retry.data)
        throw new Error("Falha ao recuperar vínculo concorrente da BM.");
      stockId = retry.data.id;
    } else stockId = created?.id;
  }
  if (!stockId) throw new Error("A criação da BM não retornou identificação.");
  const auditResult = actorId
    ? await db.from("admin_audit_log").insert({
        actor_user_id: actorId,
        action: "notion_sync.auto_move",
        entity_type: "bm_stock",
        entity_id: stockId,
        before_data: null,
        after_data: { notion_page_id: notionPageId, price_cents: item.price_cents },
        reason: "Entrada de BM completa pela sincronização Notion.",
      })
    : await db.from("notion_sync_runs").insert({
        trigger_kind: "poll",
        actor_user_id: null,
        status: "ok",
        finished_at: new Date().toISOString(),
        summary: {
          operation: "auto_move",
          bm_stock_id: stockId,
          notion_page_id: notionPageId,
          details: ["Entrada automática de BM completa sem ator humano; vínculo registrado."],
        },
      });
  const auditError = auditResult.error;
  if (auditError) throw new Error(`Falha ao auditar entrada: ${auditError.message}`);
  const { error: linkError } = await db
    .from("notion_sync_items")
    .update({
      moved_bm_stock_id: stockId,
      moved_at: new Date().toISOString(),
      moved_by: actorId,
    })
    .eq("id", item.id);
  if (linkError) throw new Error(`BM criada, mas vínculo pendente: ${linkError.message}`);
  return { moved: true, reasons: [] as string[] };
}
