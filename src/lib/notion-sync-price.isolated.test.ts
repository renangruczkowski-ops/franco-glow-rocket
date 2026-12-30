import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Only the RPC wrapper/auth dependencies are replaced. The production sync and
// Admin read handlers run against the same in-memory rows; no hosted client loads.
const state = vi.hoisted(() => ({ db: {} as { from: (table: string) => unknown } }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/section-visibility.functions", () => ({
  requireContentAdmin: async () => state.db,
}));
vi.mock("@/lib/request-ip", () => ({ requestIp: async () => null }));
vi.mock("@/integrations/supabase/client.server", () => {
  throw new Error("Hosted client forbidden in isolated Notion tests");
});

import { runNotionSync } from "./notion-sync.server";
import { getNotionSyncStatus, moveNotionItemToProducts } from "./notion-sync.functions";

type Row = Record<string, unknown>;
type Result = { data: Row | Row[] | null; error: null; count: number };
const PAGE_ID = "00000000-0000-4000-8000-000000000001";
const ITEM_ID = "00000000-0000-4000-8000-000000000002";

function memoryDb() {
  const tables: Record<string, Row[]> = {
    site_settings: [{ key: "notion_sync", value: { paused: false } }],
    notion_sync_runs: [],
    notion_sync_conflicts: [],
    notion_sync_items: [
      {
        id: ITEM_ID,
        notion_page_id: PAGE_ID,
        title: "[FICTÍCIO] BM preço teste",
        category: "BM",
        price_cents: 19700,
        info: "Dados exclusivamente fictícios",
        available: true,
        moved_bm_stock_id: null,
        sold_at: null,
        missing_since: null,
      },
    ],
    bm_stock: [],
    admin_audit_log: [],
  };
  const writes: { table: string; operation: string; payload: Row }[] = [];
  function from(table: string) {
    const source = tables[table];
    if (!source) throw new Error(`Unexpected table in isolated test: ${table}`);
    let operation = "select";
    let payload: Row = {};
    let cap = Infinity;
    let singular = false;
    const filters: ((row: Row) => boolean)[] = [];
    const execute = (): Result => {
      let rows = source.filter((row) => filters.every((filter) => filter(row)));
      if (operation === "insert") {
        const created = {
          id: `fictional-${table}-${source.length + 1}`,
          ...structuredClone(payload),
        };
        source.push(created);
        rows = [created];
      } else if (operation === "update") {
        for (const row of rows) Object.assign(row, structuredClone(payload));
      }
      if (operation !== "select")
        writes.push({ table, operation, payload: structuredClone(payload) });
      // Reads must be snapshots, not shared references: production diff logging
      // compares old values after the update has been persisted.
      const data = structuredClone(rows.slice(0, cap));
      return { data: singular ? (data[0] ?? null) : data, error: null, count: rows.length };
    };
    const query = {
      select: (..._args: unknown[]) => query,
      insert: (value: Row) => {
        operation = "insert";
        payload = value;
        return query;
      },
      update: (value: Row) => {
        operation = "update";
        payload = value;
        return query;
      },
      eq: (key: string, value: unknown) => {
        filters.push((row) => row[key] === value);
        return query;
      },
      not: (key: string, comparator: string, value: unknown) => {
        if (comparator !== "is") throw new Error("Unexpected comparator");
        filters.push((row) => row[key] !== value);
        return query;
      },
      in: (key: string, values: unknown[]) => {
        filters.push((row) => values.includes(row[key]));
        return query;
      },
      order: (..._args: unknown[]) => query,
      limit: (value: number) => {
        cap = value;
        return query;
      },
      single: async () => {
        singular = true;
        return execute();
      },
      maybeSingle: async () => {
        singular = true;
        return execute();
      },
      then: <T>(resolve: (result: Result) => T | PromiseLike<T>) =>
        Promise.resolve(execute()).then(resolve),
    };
    return query;
  }
  return { from, tables, writes };
}

function fakeNotion(value: number | null) {
  const response = {
    results: [
      {
        id: PAGE_ID,
        last_edited_time: "2026-10-26T20:00:00Z",
        properties: {
          "Project name": { title: [{ plain_text: "[FICTÍCIO] BM preço teste" }] },
          Categoria: { select: { name: "BM" } },
          Valor: { number: value },
          Informações: { rich_text: [{ plain_text: "Dados exclusivamente fictícios" }] },
        },
      },
    ],
    has_more: false,
    next_cursor: null,
  };
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (
      !input.startsWith("https://connector-gateway.lovable.dev/notion/v1/data_sources/") ||
      init?.method !== "POST"
    ) {
      throw new Error("Unexpected network request blocked");
    }
    return new Response(JSON.stringify(response), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

type AdminStatus = { pendingReview: Row[] };
const readAdmin = getNotionSyncStatus as unknown as (input: {
  context: object;
}) => Promise<AdminStatus>;
const moveAdmin = moveNotionItemToProducts as unknown as (input: {
  context: object;
  data: { id: string };
}) => Promise<unknown>;

beforeEach(() => {
  vi.stubEnv("LOVABLE_API_KEY", "fictional-test-only");
  vi.stubEnv("NOTION_API_KEY", "fictional-test-only");
  vi.stubEnv("NOTION_STOCK_WRITE_ENABLED", "true");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Network disabled in isolated test");
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Notion Valor → área Sincronização Notion → leitura do Admin (isolado)", () => {
  it("informa o modo real sem devolver credenciais ao navegador", async () => {
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-secret-notion");
    vi.stubEnv("NOTION_SYNC_AUTO_ENABLED", "true");
    vi.stubEnv("NOTION_STOCK_WRITE_ENABLED", "false");
    const db = memoryDb();
    state.db = db;
    const status = (await readAdmin({ context: {} })) as AdminStatus & {
      connectionMode: string;
      automaticEnabled: boolean;
      stockWriteEnabled: boolean;
    };
    expect(status).toMatchObject({
      connectionMode: "direct",
      automaticEnabled: true,
      stockWriteEnabled: false,
    });
    expect(JSON.stringify(status)).not.toContain("fictional-secret-notion");
  });

  it("impede publicacao manual de BMs na copia protegida", async () => {
    vi.stubEnv("NOTION_STOCK_WRITE_ENABLED", "false");
    const db = memoryDb();
    state.db = db;
    await expect(moveAdmin({ context: {}, data: { id: ITEM_ID } })).rejects.toThrow(
      "modo de revisao",
    );
    expect(db.writes).toHaveLength(0);
  });

  it("a copia guarda o Notion em staging sem modificar bm_stock quando a publicacao nao foi autorizada", async () => {
    vi.stubEnv("NOTION_STOCK_WRITE_ENABLED", "false");
    const db = memoryDb();
    state.db = db;
    fakeNotion(147);
    await runNotionSync(db, "manual", null);
    expect(db.writes.filter((write) => write.table === "bm_stock")).toHaveLength(0);
    expect(db.tables["notion_sync_items"]).toHaveLength(1);
  });

  it("BM completa entra automaticamente e repetir não duplica", async () => {
    const db = memoryDb();
    state.db = db;
    const info =
      "GASTOS TOTAIS: R$ 500,00\nANO DE CRIAÇÃO: 2023\nCONTAS DE ANÚNCIOS: 1\nCA01:\nGastos: R$ 500,00\nLimite Meta: R$ 100,00";
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              results: [
                {
                  id: PAGE_ID,
                  properties: {
                    "Project name": { title: [{ plain_text: "[FICTÍCIO] BM completa" }] },
                    Valor: { number: 147 },
                    Informações: { rich_text: [{ plain_text: info }] },
                  },
                },
              ],
              has_more: false,
            }),
            { status: 200 },
          ),
      ),
    );
    await runNotionSync(db, "manual", null);
    await runNotionSync(db, "manual", null);
    expect(db.tables["bm_stock"]).toHaveLength(1);
    expect(db.tables["bm_stock"]?.[0]).toMatchObject({ price_cents: 14700, visible: true });
    expect(db.tables["notion_sync_items"]?.[0]?.["moved_bm_stock_id"]).toBe(
      db.tables["bm_stock"]?.[0]?.["id"],
    );
  });

  it("BM com descrição fora do formato entra na vitrine mesmo assim (regra da dona)", async () => {
    const db = memoryDb();
    state.db = db;
    fakeNotion(147);
    await runNotionSync(db, "manual", null);
    expect(db.tables["bm_stock"]).toHaveLength(1);
    expect(db.tables["bm_stock"]?.[0]).toMatchObject({ price_cents: 14700, visible: true });
    const { notionBmReviewReasons } = await import("./notion-bm-eligibility");
    expect(
      notionBmReviewReasons({ title: "BM", info: "", available: true, price_cents: 14700 }),
    ).toEqual([]);
  });
  it("só fica fora o que o Notion marca como vendido/indisponível ou linha vazia sem preço", async () => {
    const { notionBmReviewReasons } = await import("./notion-bm-eligibility");
    expect(
      notionBmReviewReasons({ title: "BM", info: "", available: false, price_cents: 14700 }).length,
    ).toBe(1);
    expect(
      notionBmReviewReasons({ title: "BM", info: "", available: true, price_cents: null }).length,
    ).toBe(1);
    expect(
      notionBmReviewReasons({ title: "", info: "", available: true, price_cents: null }).length,
    ).toBe(2);
  });
  it("limite escrito como 'Limite Meta informado' é lido", async () => {
    const { parseBmInfo } = await import("./bm-stock");
    const p = parseBmInfo(
      "CA02 – Sem Gastos (ALTERA MOEDA) — AINDA NÃO CRIADA\nLimite Meta informado: R$ 1.409,00",
    );
    expect(p.accounts[0]?.limit).toBe(1409);
  });
  it("falha na consulta de entrada não cria nem informa movimento concluído", async () => {
    const db = memoryDb();
    const { moveEligibleNotionBm } = await import("./notion-bm-move.server");
    const broken = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: { message: "falha fictícia" } }),
          }),
        }),
      }),
    };
    await expect(moveEligibleNotionBm(broken, PAGE_ID, null)).rejects.toThrow("falha fictícia");
    expect(db.tables["bm_stock"]).toHaveLength(0);
  });
  it.each([
    { kind: "redução promocional", notionValue: 147, cents: 14700 },
    { kind: "aumento de preço", notionValue: 247.9, cents: 24790 },
  ])("$kind atualiza o mesmo item lido pelo painel", async ({ notionValue, cents }) => {
    const db = memoryDb();
    state.db = db;
    const fetchMock = fakeNotion(notionValue);
    expect((await readAdmin({ context: {} })).pendingReview[0]?.["price_cents"]).toBe(19700);
    const result = await runNotionSync(db, "manual", null);
    expect(result).toMatchObject({ ok: true, added: 0, updated: 1, conflicts: 0 });
    expect(db.tables["notion_sync_items"]).toHaveLength(1);
    const item = (await readAdmin({ context: {} })).pendingReview[0];
    expect(item).toMatchObject({ id: ITEM_ID, price_cents: cents });
    expect(item?.["last_synced_at"]).toEqual(expect.any(String));
    expect(result.ok && result.details).toContain(
      `Alterado: [FICTÍCIO] BM preço teste | price_cents: 19700 → ${cents}`,
    );
    expect(db.tables["notion_sync_runs"]?.[0]?.["summary"]).toMatchObject({
      recordedConflicts: 0,
      duplicatesIgnored: 0,
      conflictRegistrationFailures: 0,
    });
    expect(db.tables["bm_stock"]).toHaveLength(1);
    expect(db.tables["bm_stock"]?.[0]).toMatchObject({ price_cents: cents });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("repetir o mesmo preço não cria duplicatas nem conta outra alteração", async () => {
    const db = memoryDb();
    state.db = db;
    fakeNotion(147);
    await runNotionSync(db, "manual", null);
    const result = await runNotionSync(db, "manual", null);
    expect(result).toMatchObject({ ok: true, added: 0, updated: 0, conflicts: 0 });
    expect((await readAdmin({ context: {} })).pendingReview).toHaveLength(1);
    expect((await readAdmin({ context: {} })).pendingReview[0]?.["price_cents"]).toBe(14700);
  });

  it("alterar preço de uma BM fictícia já movida e oculta não a torna visível", async () => {
    const db = memoryDb();
    state.db = db;
    const item = db.tables["notion_sync_items"]?.[0];
    if (!item) throw new Error("Missing fictional fixture");
    item["moved_bm_stock_id"] = "fictional-hidden-bm";
    db.tables["bm_stock"]?.push({
      id: "fictional-hidden-bm",
      notion_page_id: PAGE_ID,
      title: item["title"],
      category: "BM",
      price_cents: 19700,
      info: item["info"],
      status: "published",
      visible: false,
    });
    fakeNotion(147);
    await runNotionSync(db, "manual", null);
    expect((await readAdmin({ context: {} })).pendingReview[0]?.["price_cents"]).toBe(14700);
    expect(db.tables["bm_stock"]?.[0]).toMatchObject({ price_cents: 14700, visible: false });
  });
});
describe("Conflitos não se repetem a cada sincronização (isolado)", () => {
  it("produto sem preço (Valor vazio) não gera conflito em sincronizações repetidas", async () => {
    const db = memoryDb();
    state.db = db;
    fakeNotion(null);
    for (let i = 0; i < 3; i++) await runNotionSync(db, "manual", null);
    expect(db.tables["notion_sync_conflicts"]).toHaveLength(0);
    expect(db.tables["notion_sync_items"]?.[0]?.["price_cents"]).toBeNull();
  });

  it("mesma falha em 3 sincronizações gera 1 conflito pendente só", async () => {
    const db = memoryDb();
    state.db = db;
    fakeNotion(147);
    const realFrom = db.from;
    const failing = {
      ...db,
      from: (t: string) => {
        const q = realFrom(t) as Record<string, unknown>;
        if (t !== "notion_sync_items") return q;
        const update = q["update"] as (v: Row) => unknown;
        q["update"] = (v: Row) => {
          update(v);
          return { eq: async () => ({ data: null, error: { message: "falha fictícia" } }) };
        };
        return q;
      },
    };
    for (let i = 0; i < 3; i++) await runNotionSync(failing, "manual", null);
    const open = db.tables["notion_sync_conflicts"]?.filter((c) => c["resolved"] === false);
    expect(open).toHaveLength(1);
    expect(open?.[0]).toMatchObject({
      notion_page_id: PAGE_ID,
      reason: "Falha ao atualizar o item na área de sincronização.",
    });
  });

  it("depois de resolvido, uma nova falha volta a gerar conflito", async () => {
    const db = memoryDb();
    state.db = db;
    const { recordConflictOnce } = await import("./notion-sync.server");
    const c = { notion_page_id: PAGE_ID, notion_title: "x", reason: "Falha fictícia" };
    expect(await recordConflictOnce(db, c)).toMatchObject({ recorded: true, duplicate: false });
    expect(await recordConflictOnce(db, c)).toMatchObject({ recorded: false, duplicate: true });
    const pending = db.tables["notion_sync_conflicts"]?.[0];
    if (!pending) throw new Error("Missing fictional conflict");
    pending["resolved"] = true;
    expect(await recordConflictOnce(db, c)).toMatchObject({ recorded: true, duplicate: false });
    expect(db.tables["notion_sync_conflicts"]).toHaveLength(2);
  });

  it("falha de consulta não insere conflito e não indica sucesso", async () => {
    const db = memoryDb();
    state.db = db;
    const { recordConflictOnce } = await import("./notion-sync.server");
    const realFrom = db.from;
    const broken = {
      ...db,
      from: (t: string) => {
        const q = realFrom(t) as Record<string, unknown>;
        if (t === "notion_sync_conflicts") {
          q["limit"] = () => ({
            then: (res: (r: unknown) => unknown) =>
              Promise.resolve({
                data: null,
                error: { message: "falha fictícia de consulta" },
              }).then(res),
          });
        }
        return q;
      },
    };
    const result = await recordConflictOnce(broken, {
      notion_page_id: PAGE_ID,
      notion_title: "x",
      reason: "Falha fictícia",
    });
    expect(result.recorded).toBe(false);
    expect(result.error).toContain("falha fictícia de consulta");
    expect(db.tables["notion_sync_conflicts"]).toHaveLength(0);
  });

  it("falha de inserção não indica sucesso e não grava conflito", async () => {
    const db = memoryDb();
    state.db = db;
    const { recordConflictOnce } = await import("./notion-sync.server");
    const realFrom = db.from;
    const broken = {
      ...db,
      from: (t: string) => {
        const q = realFrom(t) as Record<string, unknown>;
        if (t === "notion_sync_conflicts") {
          q["insert"] = () => ({
            then: (res: (r: unknown) => unknown) =>
              Promise.resolve({
                data: null,
                error: { message: "falha fictícia de inserção" },
              }).then(res),
          });
        }
        return q;
      },
    };
    const result = await recordConflictOnce(broken, {
      notion_page_id: PAGE_ID,
      notion_title: "x",
      reason: "Falha fictícia",
    });
    expect(result).toMatchObject({ recorded: false, duplicate: false });
    expect(result.error).toContain("falha fictícia de inserção");
    expect(db.tables["notion_sync_conflicts"]).toHaveLength(0);
  });

  it("sincronização segue ok e anota no resumo quando o conflito não pôde ser registrado", async () => {
    const db = memoryDb();
    state.db = db;
    fakeNotion(147);
    const realFrom = db.from;
    const broken = {
      ...db,
      from: (t: string) => {
        const q = realFrom(t) as Record<string, unknown>;
        if (t === "notion_sync_items") {
          const update = q["update"] as (v: Row) => unknown;
          q["update"] = (v: Row) => {
            update(v);
            return { eq: async () => ({ data: null, error: { message: "falha fictícia" } }) };
          };
        } else if (t === "notion_sync_conflicts") {
          q["insert"] = () => ({
            then: (res: (r: unknown) => unknown) =>
              Promise.resolve({
                data: null,
                error: { message: "falha fictícia de inserção" },
              }).then(res),
          });
        }
        return q;
      },
    };
    const result = await runNotionSync(broken, "manual", null);
    expect(result).toMatchObject({
      ok: true,
      conflicts: 0,
      duplicatesIgnored: 0,
      conflictRegistrationFailures: 1,
    });
    expect(db.tables["notion_sync_conflicts"]).toHaveLength(0);
    expect(
      result.ok && result.details.some((d: string) => d.includes("Conflito NÃO registrado")),
    ).toBe(true);
  });
});

describe("Contadores do resumo por resultado e caminho (isolado)", () => {
  it.each(["new-item", "staging-update", "stock-update"] as const)(
    "%s separa registro, duplicata e falhas na leitura do painel",
    async (path) => {
      const db = memoryDb();
      state.db = db;
      fakeNotion(147);
      const item = db.tables["notion_sync_items"]?.[0];
      if (!item) throw new Error("Missing fictional item");
      if (path === "new-item") db.tables["notion_sync_items"] = [];
      if (path === "stock-update") {
        item["price_cents"] = 14700;
        item["moved_bm_stock_id"] = "fictional-hidden-bm";
        db.tables["bm_stock"]?.push({
          id: "fictional-hidden-bm",
          notion_page_id: PAGE_ID,
          title: item["title"],
          category: "BM",
          price_cents: 19700,
          info: item["info"],
          status: "published",
          visible: false,
        });
      }
      let failure: "none" | "query" | "insert" = "none";
      const baseFrom = db.from;
      const broken = {
        ...db,
        from: (table: string) => {
          const q = baseFrom(table);
          const writeTable = path === "stock-update" ? "bm_stock" : "notion_sync_items";
          if (table === writeTable) {
            if (path === "new-item")
              return {
                ...q,
                insert: () =>
                  Promise.resolve({ data: null, error: { message: "fictitious item failure" } }),
              };
            return {
              ...q,
              update: () => ({
                eq: async () => ({ data: null, error: { message: "fictitious update failure" } }),
              }),
            };
          }
          if (table === "notion_sync_conflicts" && failure === "query") {
            const methods = q as Record<string, unknown>;
            methods["limit"] = () =>
              Promise.resolve({ data: null, error: { message: "fictitious query failure" } });
          }
          if (table === "notion_sync_conflicts" && failure === "insert") {
            return {
              ...q,
              insert: () =>
                Promise.resolve({ data: null, error: { message: "fictitious insert failure" } }),
            };
          }
          return q;
        },
      };
      const assertRun = async (recorded: number, duplicates: number, failures: number) => {
        const result = await runNotionSync(broken, "manual", null);
        expect(result).toMatchObject({
          ok: true,
          conflicts: recorded,
          duplicatesIgnored: duplicates,
          conflictRegistrationFailures: failures,
        });
        const status = (await readAdmin({ context: {} })) as AdminStatus & { runs: Row[] };
        const latest = status.runs.at(-1);
        expect(latest).toMatchObject({
          conflicts: recorded,
          summary: {
            recordedConflicts: recorded,
            duplicatesIgnored: duplicates,
            conflictRegistrationFailures: failures,
          },
        });
        return latest;
      };
      await assertRun(1, 0, 0);
      await assertRun(0, 1, 0);
      failure = "query";
      const queryRun = await assertRun(0, 0, 1);
      expect(queryRun?.["summary"]).toMatchObject({
        details: [expect.stringContaining("fictitious query failure")],
      });
      const pending = db.tables["notion_sync_conflicts"]?.[0];
      if (!pending) throw new Error("Missing fictional conflict");
      pending["resolved"] = true;
      failure = "insert";
      const insertRun = await assertRun(0, 0, 1);
      expect(insertRun?.["summary"]).toMatchObject({
        details: [expect.stringContaining("fictitious insert failure")],
      });
      expect(db.tables["notion_sync_conflicts"]).toHaveLength(1);
      if (path === "stock-update") expect(db.tables["bm_stock"]?.[0]?.["visible"]).toBe(false);
    },
  );
});
