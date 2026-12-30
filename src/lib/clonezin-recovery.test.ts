import { describe, expect, it, vi } from "vitest";
import {
  buyAndStoreInstagram,
  ensureInstagramUnits,
  recoverPendingPurchases,
} from "./clonezin.server";

type Row = Record<string, unknown>;

/** Banco falso em memória: só o necessário para compra guardada → estoque. */
function fakeDb(opts: { failImports?: number; failRecords?: number } = {}) {
  const tables: Record<string, Row[]> = { clonezin_purchases: [], inventory_items: [] };
  let failImports = opts.failImports ?? 0;
  let failRecords = opts.failRecords ?? 0;
  const rpcCalls: unknown[] = [];
  function from(name: string) {
    const filters: Array<(r: Row) => boolean> = [];
    let op: "select" | "update" | "upsert" = "select";
    let payload: Row = {};
    let head = false;
    const chain: Record<string, unknown> = {
      select(_c?: string, o?: { head?: boolean }) {
        head = Boolean(o?.head);
        return chain;
      },
      eq(k: string, v: unknown) {
        filters.push((r) => r[k] === v);
        return chain;
      },
      in(k: string, v: unknown[]) {
        filters.push((r) => v.includes(r[k]));
        return chain;
      },
      order() {
        return chain;
      },
      limit() {
        return chain;
      },
      update(p: Row) {
        op = "update";
        payload = p;
        return chain;
      },
      upsert(p: Row) {
        op = "upsert";
        payload = p;
        return chain;
      },
      single() {
        return run(true);
      },
      then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
        return run(false).then(res, rej);
      },
    };
    async function run(single: boolean) {
      const rows = tables[name] ?? [];
      if (op === "upsert") {
        if (failRecords > 0) {
          failRecords--;
          return { data: null, error: { message: "db fora" } };
        }
        let r = rows.find((x) => x["transaction_id"] === payload["transaction_id"]);
        if (!r) {
          r = { id: crypto.randomUUID(), status: "bought", attempts: 0, ...payload };
          rows.push(r);
        }
        return { data: r, error: null };
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        hit.forEach((r) => Object.assign(r, payload));
        return { data: null, error: null };
      }
      if (head) return { count: hit.length, error: null };
      return { data: single ? hit[0] : hit, error: null };
    }
    return chain;
  }
  async function rpc(_fn: string, args: { p_units: Array<{ value: string; fp: string }> }) {
    rpcCalls.push(args);
    if (failImports > 0) {
      failImports--;
      return { data: null, error: { message: "estoque fora" } };
    }
    for (const u of args.p_units)
      tables["inventory_items"]!.push({ product_id: 278, status: "available", fingerprint: u.fp });
    return { data: { id: crypto.randomUUID(), imported: args.p_units.length }, error: null };
  }
  return { db: { from, rpc } as never, tables, rpcCalls };
}

const supplierReply = (n: number, tx = "TX1") => ({
  status: "success",
  trans_id: tx,
  data: Array.from({ length: n }, (_, i) => `id${i}|senha${i}|2fa${i}|cookie${i}`),
});

describe("recuperação da compra no fornecedor (sem gastar saldo)", () => {
  it("guarda a compra quando o estoque falha e recupera sem comprar de novo", async () => {
    const { db, tables } = fakeDb({ failImports: 1 });
    const buy = vi.fn(async (n: number) => supplierReply(n));
    await expect(buyAndStoreInstagram(db, 2, "u1", { buy })).rejects.toThrow(
      /sem comprar outra vez/,
    );
    expect(tables["clonezin_purchases"]![0]!["status"]).toBe("bought");
    expect(tables["inventory_items"]).toHaveLength(0);
    const r = await recoverPendingPurchases(db);
    expect(r).toEqual({ recovered: 2, failed: 0 });
    expect(tables["inventory_items"]).toHaveLength(2);
    expect(tables["clonezin_purchases"]![0]!["status"]).toBe("imported");
    expect(buy).toHaveBeenCalledTimes(1);
  });

  it("checkout seguinte usa as contas guardadas e não compra de novo", async () => {
    const { db, tables } = fakeDb({ failImports: 1 });
    const buy = vi.fn(async (n: number) => supplierReply(n));
    await expect(buyAndStoreInstagram(db, 3, "u1", { buy })).rejects.toThrow();
    const bought = await ensureInstagramUnits(db, 3, "u2", { buy });
    expect(bought).toBe(0);
    expect(buy).toHaveBeenCalledTimes(1);
    expect(tables["inventory_items"]).toHaveLength(3);
  });

  it("reimportar não duplica unidades já no estoque", async () => {
    const { db, tables } = fakeDb();
    await buyAndStoreInstagram(db, 2, "u1", { buy: async (n) => supplierReply(n) });
    tables["clonezin_purchases"]![0]!["status"] = "bought"; // simula falha ao marcar como importada
    const r = await recoverPendingPurchases(db);
    expect(r.recovered).toBe(0);
    expect(tables["inventory_items"]).toHaveLength(2);
    expect(tables["clonezin_purchases"]![0]!["status"]).toBe("imported");
  });

  it("Instagram entrega formato inesperado sem bloquear e recupera sem recompra", async () => {
    const { db, tables } = fakeDb();
    const odd = { status: "success", trans_id: "TX9", data: ["só-um-campo"] };
    const buy = vi.fn(async () => odd);
    expect(await buyAndStoreInstagram(db, 1, "u1", { buy })).toBe(1);
    const row = tables["clonezin_purchases"]?.[0];
    if (!row) throw new Error("Compra não registrada");
    expect(row["status"]).toBe("imported");
    expect(row["units"]).toEqual(odd);
    expect(tables["inventory_items"]).toHaveLength(1);
    row["status"] = "bought";
    expect(await recoverPendingPurchases(db)).toEqual({ recovered: 0, failed: 0 });
    expect(buy).toHaveBeenCalledTimes(1);
  });

  it("falha passageira ao guardar é repetida antes de desistir", async () => {
    const { db, tables } = fakeDb({ failRecords: 2 });
    await buyAndStoreInstagram(db, 1, "u1", { buy: async (n) => supplierReply(n) });
    expect(tables["inventory_items"]).toHaveLength(1);
  });

  it("recusa do fornecedor não grava nada", async () => {
    const { db, tables } = fakeDb();
    await expect(
      buyAndStoreInstagram(db, 1, "u1", {
        buy: async () => ({ status: "error", msg: "sem saldo" }),
      }),
    ).rejects.toThrow(/sem saldo/);
    expect(tables["clonezin_purchases"]).toHaveLength(0);
  });
});
