// Sincronização Notion → área de espera "Sincronização Notion" (somente servidor).
//
// Fonte da verdade para os campos públicos: base "@contingenciafranco" do Notion.
//   - Controlados pelo Notion: título, categoria, preço (Valor), informações, disponibilidade.
//   - Controlados pelo site: estoque vendido, pedidos, entregas, promoções, ordem, tipo de ativo.
//
// Itens completos entram automaticamente em BMs; exceções permanecem para análise.
//   - Tudo é registrado em notion_sync_items antes da validação/entrada.
//   - Ocultações manuais e vendas nunca são revertidas.
//   - Itens já movidos continuam sincronizando título/preço/disponibilidade no bm_stock.
//
// Proteções:
//   - Vínculo pelo ID estável da página do Notion (nunca só pelo título).
//   - BM vendida no site NUNCA volta ao estoque por causa do Notion.
//   - Falha de conexão ou leitura vazia inesperada aborta SEM desativar nada.

import { extractBmCode } from "./notion-bm-code";
import { moveEligibleNotionBm } from "./notion-bm-move.server";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/notion";
const NOTION_API_URL = "https://api.notion.com";
const DATA_SOURCE_ID = "238dc30a-318d-82d5-b333-872fff5aaf43";
const NOTION_VERSION = "2025-09-03";

/** Never send the integration token to the browser or the Lovable connector gateway. */
function notionConnection() {
  const directKey = process.env["NOTION_DIRECT_API_KEY"]?.trim();
  const sourceId = process.env["NOTION_DATA_SOURCE_ID"]?.trim() || DATA_SOURCE_ID;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sourceId)) {
    throw new Error("Identificador da base do Notion invalido no servidor.");
  }
  if (directKey) {
    return {
      url: `${NOTION_API_URL}/v1/data_sources/${sourceId}/query`,
      headers: {
        Authorization: `Bearer ${directKey}`,
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
      },
    };
  }
  // Backwards compatibility while existing installations move to direct API access.
  const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
  const notionKey = process.env["NOTION_API_KEY"]?.trim();
  if (!lovableKey || !notionKey)
    throw new Error(
      "Conexao com o Notion nao esta configurada no servidor: defina NOTION_DIRECT_API_KEY.",
    );
  return {
    url: `${GATEWAY_URL}/v1/data_sources/${sourceId}/query`,
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": notionKey,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
  };
}

export type NotionBmRow = {
  notionPageId: string;
  title: string;
  category: string | null;
  priceCents: number | null;
  info: string | null;
  available: boolean;
  /** Venda confirmada no Notion: somente categoria VENDIDOS. */
  soldInNotion: boolean;
  editedAt: string;
};

type SyncSummary = {
  added: number;
  updated: number;
  removed: number;
  /** Apenas conflitos efetivamente inseridos nesta execução. */
  conflicts: number;
  duplicatesIgnored: number;
  conflictRegistrationFailures: number;
  details: string[];
};

function richText(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .map((t) => (t as { plain_text?: string }).plain_text ?? "")
    .join("")
    .trim();
}

function mapPage(page: Record<string, unknown>): NotionBmRow | null {
  const props = (page["properties"] ?? {}) as Record<string, Record<string, unknown>>;
  const title = richText((props["Project name"] ?? {})["title"]);
  if (!title) return null;
  const categoria = props["Categoria"]?.["select"] as { name?: string } | null;
  const status = props["Status"]?.["status"] as { name?: string } | null;
  const valor = props["Valor"]?.["number"];
  const info = richText(props["Informações"]?.["rich_text"]);
  const archived = page["archived"] === true || page["in_trash"] === true;
  const categoryName = categoria?.name ?? null;
  // Nesta base, "Done" é usado em BMs à venda (não significa venda). Só a categoria VENDIDOS confirma venda.
  void status;
  const available = !archived && categoryName !== "VENDIDOS";
  return {
    notionPageId: String(page["id"]),
    title,
    category: categoryName,
    priceCents:
      typeof valor === "number" && Number.isFinite(valor) ? Math.round(valor * 100) : null,
    info: info || null,
    available,
    soldInNotion: categoryName === "VENDIDOS",
    editedAt: String(page["last_edited_time"] ?? ""),
  };
}

export async function fetchNotionBms(): Promise<NotionBmRow[]> {
  const { url, headers } = notionConnection();
  const rows: NotionBmRow[] = [];
  let cursor: string | undefined;
  let complete = false;
  for (let page = 0; page < 20; page++) {
    const body: Record<string, unknown> = { page_size: 100 };
    if (cursor) body["start_cursor"] = cursor;
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Falha ao ler a base do Notion [${res.status}]: ${text.slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      results?: Record<string, unknown>[];
      has_more?: boolean;
      next_cursor?: string | null;
    };
    for (const p of data.results ?? []) {
      const mapped = mapPage(p);
      if (mapped) rows.push(mapped);
    }
    if (!data.has_more) {
      complete = true;
      break;
    }
    if (!data.next_cursor) break;
    cursor = data.next_cursor;
  }
  // Leitura incompleta nunca pode alterar disponibilidade nem estoque.
  if (!complete) throw new Error("Leitura do Notion incompleta; nada foi alterado.");
  return rows;
}

export function slugify(title: string, id: string) {
  const base =
    title
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 60) || "bm";
  return `${base}-${id.slice(0, 8)}`;
}

type Db = {
  from: (table: string) => any;
};

/**
 * Registra um conflito só se ainda não houver um pendente (não resolvido)
 * para o mesmo item do Notion e o mesmo motivo — evita repetição a cada sync.
 * Erros de consulta e de inserção NUNCA indicam sucesso: devolvem recorded=false
 * com a mensagem do erro, e a consulta que falha não chega a inserir nada
 * (nada de criar duplicata às cegas).
 */
export type ConflictRecordResult = { recorded: boolean; duplicate: boolean; error?: string };

export async function recordConflictOnce(
  db: any,
  conflict: Record<string, unknown>,
): Promise<ConflictRecordResult> {
  const { data: existing, error: selectError } = await db
    .from("notion_sync_conflicts")
    .select("id")
    .eq("notion_page_id", conflict["notion_page_id"])
    .eq("reason", conflict["reason"])
    .eq("resolved", false)
    .limit(1);
  if (selectError) {
    return {
      recorded: false,
      duplicate: false,
      error: `Falha ao consultar conflitos pendentes: ${selectError.message ?? String(selectError)}`,
    };
  }
  if (Array.isArray(existing) && existing.length > 0) return { recorded: false, duplicate: true };
  const { error: insertError } = await db
    .from("notion_sync_conflicts")
    .insert({ resolved: false, ...conflict });
  if (insertError) {
    return {
      recorded: false,
      duplicate: false,
      error: `Falha ao registrar o conflito: ${insertError.message ?? String(insertError)}`,
    };
  }
  return { recorded: true, duplicate: false };
}

export async function runNotionSync(
  db: Db,
  triggerKind: "manual" | "webhook" | "poll",
  actorId: string | null,
) {
  // Pausa configurada no Admin interrompe qualquer sincronização.
  const { data: settings } = await db
    .from("site_settings")
    .select("value")
    .eq("key", "notion_sync")
    .maybeSingle();
  if (settings?.value?.paused === true) {
    return {
      ok: false as const,
      paused: true as const,
      message: "Sincronização pausada no painel Admin.",
    };
  }

  const { data: run, error: runError } = await db
    .from("notion_sync_runs")
    .insert({ trigger_kind: triggerKind, actor_user_id: actorId })
    .select("id")
    .single();
  if (runError) throw new Error("Não foi possível registrar a sincronização.");
  const runId = run.id as string;

  const finish = async (fields: Record<string, unknown>) => {
    await db
      .from("notion_sync_runs")
      .update({ finished_at: new Date().toISOString(), ...fields })
      .eq("id", runId);
  };

  let notionRows: NotionBmRow[];
  try {
    notionRows = await fetchNotionBms();
  } catch (err) {
    // Falha de conexão: NÃO desativa nada no catálogo.
    await finish({ status: "error", error: err instanceof Error ? err.message : String(err) });
    throw err;
  }

  // Leitura vazia inesperada: aborta sem tocar em nada (proteção contra resposta incompleta).
  const { data: existingCountRows } = await db.from("notion_sync_items").select("id").limit(1);
  if (notionRows.length === 0 && (existingCountRows ?? []).length > 0) {
    await finish({
      status: "error",
      error: "A base do Notion respondeu sem registros; área de sincronização preservada.",
    });
    throw new Error("A base do Notion respondeu sem registros; área de sincronização preservada.");
  }

  const summary: SyncSummary = {
    added: 0,
    updated: 0,
    removed: 0,
    conflicts: 0,
    duplicatesIgnored: 0,
    conflictRegistrationFailures: 0,
    details: [],
  };
  const recordConflict = async (conflict: Record<string, unknown>) => {
    const result = await recordConflictOnce(db, conflict);
    if (result.recorded) summary.conflicts++;
    else if (result.duplicate) summary.duplicatesIgnored++;
    else {
      summary.conflictRegistrationFailures++;
      summary.details.push(`Conflito NÃO registrado: ${result.error}`);
    }
  };
  // Cloned stores stage products by default; publishing requires explicit stock ownership approval.
  const stockWriteEnabled = process.env["NOTION_STOCK_WRITE_ENABLED"] === "true";
  const autoMove = async (row: NotionBmRow) => {
    if (!stockWriteEnabled) return;
    try {
      const result = await moveEligibleNotionBm(db, row.notionPageId, actorId);
      if (result.moved) summary.details.push(`Entrada automática em BMs com Gastos: ${row.title}`);
    } catch (error) {
      await recordConflict({
        notion_page_id: row.notionPageId,
        notion_title: row.title,
        reason: "Falha na entrada automática em BMs com Gastos.",
        payload: { error: error instanceof Error ? error.message : String(error) },
      });
      summary.details.push(`Entrada NÃO concluída: ${row.title}`);
    }
  };

  const { data: stagingRows, error: stagingError } = await db
    .from("notion_sync_items")
    .select(
      "id, notion_page_id, title, category, price_cents, info, available, moved_bm_stock_id, sold_at, missing_since",
    );
  if (stagingError) {
    await finish({ status: "error", error: stagingError.message });
    throw new Error(stagingError.message);
  }
  const staging = stagingRows ?? [];
  const stagingByNotionId = new Map(staging.map((r: any) => [r.notion_page_id as string, r]));

  // BMs vinculadas ao Notion por sincronizações antigas (antes da área de espera):
  // recria o vínculo em notion_sync_items apontando para a BM já publicada,
  // para que título/preço/disponibilidade continuem sincronizando.
  const { data: linkedStock, error: linkedError } = await db
    .from("bm_stock")
    .select("id, notion_page_id, title, category, price_cents, info, status, visible")
    .not("notion_page_id", "is", null);
  if (linkedError) {
    await finish({ status: "error", error: linkedError.message });
    throw new Error(linkedError.message);
  }
  const linkedByNotionId = new Map<string, any>(
    (linkedStock ?? []).map((r: any) => [r.notion_page_id as string, r]),
  );
  for (const [notionId, stock] of linkedByNotionId) {
    if (stagingByNotionId.has(notionId)) continue;
    const { data: created, error } = await db
      .from("notion_sync_items")
      .insert({
        notion_page_id: notionId,
        title: stock.title,
        category: stock.category,
        price_cents: stock.price_cents,
        info: stock.info ?? "",
        available: stock.status !== "sold" && stock.visible !== false,
        moved_bm_stock_id: stock.id,
        moved_at: new Date().toISOString(),
      })
      .select(
        "id, notion_page_id, title, category, price_cents, info, available, moved_bm_stock_id, sold_at, missing_since",
      )
      .single();
    if (!error && created) {
      staging.push(created);
      stagingByNotionId.set(notionId, created);
      summary.details.push(`Vínculo restaurado: ${stock.title}`);
    }
  }

  // Produtos já movidos para o catálogo continuam sincronizando no bm_stock.
  const movedIds = staging
    .filter((r: any) => r.moved_bm_stock_id)
    .map((r: any) => r.moved_bm_stock_id as string);
  const stockById = new Map<string, any>();
  if (movedIds.length > 0) {
    const { data: stockRows, error: stockError } = await db
      .from("bm_stock")
      .select("id, title, category, price_cents, info, status, visible, notion_page_id")
      .in("id", movedIds);
    if (stockError) {
      await finish({ status: "error", error: stockError.message });
      throw new Error(stockError.message);
    }
    for (const r of stockRows ?? []) stockById.set(r.id as string, r);
  }

  const seenNotionIds = new Set<string>();

  for (const row of notionRows) {
    seenNotionIds.add(row.notionPageId);
    const item: any = stagingByNotionId.get(row.notionPageId);

    if (!item) {
      // BM da loja desvinculada do Notion (ex.: apagada por engano) voltando como
      // página nova: religa pelo código do título, sem duplicar nem mudar visibilidade.
      const code = extractBmCode(row.title);
      if (stockWriteEnabled && code) {
        const { data: unlinked } = await db
          .from("bm_stock")
          .select("id, title, status")
          .is("notion_page_id", null)
          .neq("status", "sold");
        const hits = (unlinked ?? []).filter((s: any) => extractBmCode(s.title) === code);
        if (hits.length === 1) {
          const stock = hits[0];
          const { error: linkErr } = await db
            .from("bm_stock")
            .update({
              notion_page_id: row.notionPageId,
              notion_synced_at: new Date().toISOString(),
            })
            .eq("id", stock.id);
          if (!linkErr) {
            const { error: insErr } = await db.from("notion_sync_items").insert({
              notion_page_id: row.notionPageId,
              title: row.title,
              category: row.category,
              price_cents: row.priceCents,
              info: row.info ?? "",
              available: row.available,
              moved_bm_stock_id: stock.id,
              moved_at: new Date().toISOString(),
            });
            if (!insErr) {
              summary.details.push(`Religada à BM existente (${code}): ${row.title}`);
              continue;
            }
            await db.from("bm_stock").update({ notion_page_id: null }).eq("id", stock.id);
          }
          await recordConflict({
            notion_page_id: row.notionPageId,
            notion_title: row.title,
            bm_stock_id: stock.id,
            reason: `Falha ao religar a BM existente (${code}); nada foi duplicado.`,
            payload: {},
          });
          continue;
        }
        if (hits.length > 1) {
          await recordConflict({
            notion_page_id: row.notionPageId,
            notion_title: row.title,
            reason: `Mais de uma BM na loja com o código ${code}; religue manualmente.`,
            payload: {},
          });
          continue;
        }
      }
      // Registrar antes de avaliar a entrada automática.
      const { error } = await db.from("notion_sync_items").insert({
        notion_page_id: row.notionPageId,
        title: row.title,
        category: row.category,
        price_cents: row.priceCents,
        info: row.info ?? "",
        available: row.available,
        sold_at: row.soldInNotion ? new Date().toISOString() : null,
      });
      if (error) {
        await recordConflict({
          notion_page_id: row.notionPageId,
          notion_title: row.title,
          reason: "Falha ao registrar o item do Notion na área de sincronização.",
          payload: { error: error.message },
        });
      } else {
        summary.added++;
        summary.details.push(`Novo na área de sincronização: ${row.title}`);
        await autoMove(row);
      }
      continue;
    }

    // Item já conhecido: atualiza os campos controlados pelo Notion.
    const update: Record<string, unknown> = { last_synced_at: new Date().toISOString() };
    let changed = false;
    if (item.title !== row.title) {
      update["title"] = row.title;
      changed = true;
    }
    if ((item.category ?? null) !== row.category) {
      update["category"] = row.category;
      changed = true;
    }
    if (item.price_cents !== row.priceCents) {
      update["price_cents"] = row.priceCents;
      changed = true;
    }
    if ((item.info ?? "") !== (row.info ?? "")) {
      update["info"] = row.info ?? "";
      changed = true;
    }
    if (item.available !== row.available) {
      update["available"] = row.available;
      changed = true;
    }
    if (item.missing_since) {
      update["missing_since"] = null;
      changed = true;
    }
    if (row.soldInNotion && !item.sold_at) {
      update["sold_at"] = new Date().toISOString();
      changed = true;
    }
    if (!row.soldInNotion && item.sold_at) {
      update["sold_at"] = null;
      changed = true;
    }
    if (changed) {
      const { error } = await db.from("notion_sync_items").update(update).eq("id", item.id);
      if (error) {
        await recordConflict({
          notion_page_id: row.notionPageId,
          notion_title: row.title,
          reason: "Falha ao atualizar o item na área de sincronização.",
          payload: { error: error.message },
        });
        continue;
      }
      summary.updated++;
      // Registro auditável: valor anterior → atual de cada campo alterado.
      const diffs = Object.keys(update)
        .filter((k) => k !== "last_synced_at")
        .map((k) => `${k}: ${JSON.stringify(item[k] ?? null)} → ${JSON.stringify(update[k])}`);
      summary.details.push(`Alterado: ${row.title} | ${diffs.join("; ")}`);
    }

    if (!item.moved_bm_stock_id) await autoMove(row);

    // Se já foi movido para os produtos, reflete no bm_stock (BM vendida nunca reabre).
    if (stockWriteEnabled && item.moved_bm_stock_id) {
      const stock = stockById.get(item.moved_bm_stock_id as string);
      if (!stock) continue;
      const isSoldOnSite = stock.status === "sold";
      const stockUpdate: Record<string, unknown> = { notion_synced_at: new Date().toISOString() };
      let stockChanged = false;
      if (stock.title !== row.title) {
        stockUpdate["title"] = row.title;
        stockChanged = true;
      }
      if ((stock.category ?? null) !== row.category) {
        stockUpdate["category"] = row.category;
        stockChanged = true;
      }
      if (row.priceCents !== null && stock.price_cents !== row.priceCents) {
        stockUpdate["price_cents"] = row.priceCents;
        stockChanged = true;
      }
      if ((stock.info ?? "") !== (row.info ?? "")) {
        stockUpdate["info"] = row.info ?? "";
        stockChanged = true;
      }
      // Indisponível no Notion → esconde da loja. Disponível → NUNCA republica sozinho.
      if (!isSoldOnSite && !row.available && stock.visible) {
        stockUpdate["visible"] = false;
        stockChanged = true;
        summary.removed++;
      }
      if (!isSoldOnSite && row.soldInNotion) {
        stockUpdate["status"] = "sold";
        stockUpdate["visible"] = false;
        stockChanged = true;
      }
      if (stockChanged) {
        const { error } = await db.from("bm_stock").update(stockUpdate).eq("id", stock.id);
        if (error) {
          await recordConflict({
            notion_page_id: row.notionPageId,
            notion_title: row.title,
            bm_stock_id: stock.id,
            reason: "Falha ao atualizar o produto publicado a partir do Notion.",
            payload: { error: error.message },
          });
        }
      }
    }
  }

  // Regra da dona: BM vendida é APAGADA do Notion. Ausente numa leitura COMPLETA
  // (leitura vazia já abortou acima) = vendida → sai da loja e vai para "Vendidos".
  // Histórico, pedidos e entregas são preservados; nada é apagado.
  for (const s of staging as any[]) {
    if (seenNotionIds.has(s.notion_page_id)) continue;
    const now = new Date().toISOString();
    if (!s.missing_since || !s.sold_at || s.available) {
      const { error } = await db
        .from("notion_sync_items")
        .update({
          missing_since: s.missing_since ?? now,
          sold_at: s.sold_at ?? now,
          available: false,
        })
        .eq("id", s.id);
      if (error) continue;
    }
    if (stockWriteEnabled && s.moved_bm_stock_id) {
      const stock = stockById.get(s.moved_bm_stock_id as string);
      // Vínculo antigo (página recriada no Notion): se a BM está ligada a outra página
      // que continua no Notion, este registro velho nunca esconde a BM.
      const stillInNotion =
        stock?.notion_page_id &&
        stock.notion_page_id !== s.notion_page_id &&
        seenNotionIds.has(stock.notion_page_id);
      if (stock && stock.status !== "sold" && stock.visible && !stillInNotion) {
        const { error } = await db
          .from("bm_stock")
          .update({ visible: false, notion_synced_at: now })
          .eq("id", stock.id);
        if (!error) {
          summary.removed++;
          summary.details.push(`Removida da loja (apagada do Notion = vendida): ${s.title}`);
        } else
          await recordConflict({
            notion_page_id: s.notion_page_id,
            notion_title: s.title,
            bm_stock_id: stock.id,
            reason: "Falha ao retirar da loja a BM apagada do Notion.",
            payload: { error: error.message },
          });
      }
    }
  }

  await finish({
    status: "ok",
    added: summary.added,
    updated: summary.updated,
    removed: summary.removed,
    conflicts: summary.conflicts,
    summary: {
      recordedConflicts: summary.conflicts,
      duplicatesIgnored: summary.duplicatesIgnored,
      conflictRegistrationFailures: summary.conflictRegistrationFailures,
      details: summary.details.slice(0, 50),
    },
  });
  // Preserva a pausa e demais chaves; só registra o horário do sucesso.
  const { data: cur } = await db
    .from("site_settings")
    .select("value")
    .eq("key", "notion_sync")
    .maybeSingle();
  await db
    .from("site_settings")
    .update({
      value: {
        ...((cur?.value ?? {}) as Record<string, unknown>),
        last_success_at: new Date().toISOString(),
      },
    })
    .eq("key", "notion_sync");

  return { ok: true as const, paused: false as const, runId, ...summary };
}
