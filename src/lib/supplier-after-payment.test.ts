import { describe, expect, it, vi } from "vitest";
import { fulfillSupplierOrder, PERFIL_ANTIGO_PRODUCT_ID } from "./clonezin.server";

type Row = Record<string, unknown>;
const P = PERFIL_ANTIGO_PRODUCT_ID;

/** Banco falso em memória para o fluxo pós-pagamento (sem chamadas reais). */
function fakeDb(order: Row) {
  const t: Record<string, Row[]> = {
    orders: [order],
    user_roles: [{ user_id: "inventory-admin", role: "super_admin" }],
    profiles: [{ user_id: "inventory-admin", account_status: "active" }],
    order_items: [{ id: "it1", order_id: order["id"], product_id: P, quantity: 2 }],
    order_item_deliveries: [],
    inventory_reservations: [],
    inventory_items: [],
    clonezin_purchases: [],
    order_events: [],
  };
  function from(name: string) {
    const f: Array<(r: Row) => boolean> = [];
    let op = "select";
    let payload: Row = {};
    let head = false;
    const c: Record<string, unknown> = {
      select(_s?: string, o?: { head?: boolean }) {
        head = Boolean(o?.head);
        return c;
      },
      eq(k: string, v: unknown) {
        if (!k.includes(".")) f.push((r) => r[k] === v);
        return c;
      },
      in(k: string, v: unknown[]) {
        f.push((r) => v.includes(r[k]));
        return c;
      },
      gte() {
        return c;
      },
      limit() {
        return c;
      },
      order() {
        return c;
      },
      insert(p: Row) {
        op = "insert";
        payload = p;
        return c;
      },
      update(p: Row) {
        op = "update";
        payload = p;
        return c;
      },
      single() {
        return run(true);
      },
      maybeSingle() {
        return run(true);
      },
      then(a: (v: unknown) => unknown, b: (e: unknown) => unknown) {
        return run(false).then(a, b);
      },
    };
    async function run(single: boolean) {
      const rows = t[name]!;
      if (op === "insert") {
        if (
          name === "clonezin_purchases" &&
          rows.some(
            (r) =>
              r["order_id"] === payload["order_id"] && r["product_id"] === payload["product_id"],
          )
        )
          return { data: null, error: { code: "23505", message: "dup" } };
        const r = { id: crypto.randomUUID(), attempts: 0, ...payload };
        rows.push(r);
        return { data: r, error: null };
      }
      const hit = rows.filter((r) => f.every((x) => x(r)));
      if (op === "update") {
        hit.forEach((r) => Object.assign(r, payload));
        return { data: single ? hit[0] : hit, error: null };
      }
      if (head) return { count: hit.length, error: null };
      return { data: single ? (hit[0] ?? null) : hit, error: null };
    }
    return c;
  }
  async function rpc(fn: string, a: Record<string, unknown>) {
    if (fn === "import_inventory_batch_service") {
      for (const u of a["p_units"] as Array<{ fp: string }>)
        t["inventory_items"]!.push({
          id: crypto.randomUUID(),
          product_id: P,
          status: "available",
          fingerprint: u.fp,
        });
      return { data: {}, error: null };
    }
    if (fn === "reserve_inventory_items_service") {
      const free = t["inventory_items"]!.filter((i) => i["status"] === "available").slice(
        0,
        a["p_quantity"] as number,
      );
      if (free.length < (a["p_quantity"] as number))
        return { data: null, error: { message: "sem estoque" } };
      free.forEach((i) => {
        i["status"] = "reserved";
        t["inventory_reservations"]!.push({
          inventory_item_id: i["id"],
          order_id: a["p_order_id"],
          status: "active",
        });
      });
      return { data: free.length, error: null };
    }
    if (fn === "deliver_inventory_item_service") {
      if (t["inventory_reservations"]!.filter((r) => r["status"] === "active").length < 2)
        return { data: null, error: null };
      t["order_item_deliveries"]!.push({
        order_item_id: a["p_order_item_id"],
        status: "delivered",
      });
      return { data: "d1", error: null };
    }
    return { data: null, error: null };
  }
  return { db: { from, rpc } as never, t };
}

const paid = (over: Row = {}) => ({
  id: "o1",
  user_id: "u1",
  status: "awaiting_delivery",
  payment_status: "confirmed",
  environment: "production",
  created_at: "2026-10-30T00:00:00Z",
  ...over,
});
const reply = { status: "success", trans_id: "T9", data: ["a|1|x", "b|2|y"] };

describe("fornecedor: compra só após pagamento confirmado", () => {
  it("não compra enquanto o pagamento não foi confirmado", async () => {
    const { db } = fakeDb(paid({ status: "awaiting_payment", payment_status: "pending" }));
    const buy = vi.fn(async () => reply);
    expect(await fulfillSupplierOrder(db, "o1", { buy })).toBe("skipped");
    expect(buy).not.toHaveBeenCalled();
  });
  it("pagamento confirmado: compra uma vez e entrega", async () => {
    const { db, t } = fakeDb(paid());
    const buy = vi.fn(async () => reply);
    expect(await fulfillSupplierOrder(db, "o1", { buy })).toBe("delivered");
    expect(buy).toHaveBeenCalledTimes(1);
    expect(t["orders"]![0]!["status"]).toBe("delivered");
  });
  it("compra dois perfis e importa com administrador ativo, nunca com o cliente", async () => {
    const { db, t } = fakeDb(paid());
    const buy = vi.fn(async () => reply);
    expect(await fulfillSupplierOrder(db, "o1", { buy })).toBe("delivered");
    expect(buy).toHaveBeenCalledWith(2);
    expect(t["clonezin_purchases"]?.[0]?.["actor"]).toBe("inventory-admin");
  });
  it("sem administrador ativo não gasta saldo no fornecedor", async () => {
    const { db, t } = fakeDb(paid());
    t["profiles"] = [];
    const buy = vi.fn(async () => reply);
    expect(await fulfillSupplierOrder(db, "o1", { buy })).toBe("pending");
    expect(buy).not.toHaveBeenCalled();
  });
  it("Shopclone envia id=4302 e amount=2 em minúsculas", async () => {
    const { db } = fakeDb(paid());
    const fetcher = vi.fn(async () => new Response(JSON.stringify(reply), { status: 200 }));
    vi.stubEnv("LOVABLE_API_KEY", "simulated-gateway");
    vi.stubEnv("UDC_SHOPCLONE_API_KEY", "simulated-connection");
    vi.stubGlobal("fetch", fetcher);
    try {
      expect(await fulfillSupplierOrder(db, "o1")).toBe("delivered");
      const call = fetcher.mock.calls[0] as unknown as [string, RequestInit] | undefined;
      const form = new URLSearchParams(String(call?.[1]?.body ?? ""));
      expect(form.get("id")).toBe("4302");
      expect(form.get("amount")).toBe("2");
      expect(form.has("ID")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
  it("duas execuções simultâneas do mesmo pedido compram uma única vez", async () => {
    const { db } = fakeDb(paid());
    const buy = vi.fn(async () => reply);
    await Promise.all([
      fulfillSupplierOrder(db, "o1", { buy }),
      fulfillSupplierOrder(db, "o1", { buy }),
    ]);
    await fulfillSupplierOrder(db, "o1", { buy });
    expect(buy).toHaveBeenCalledTimes(1);
  });
  it("falha de rede na compra vai para revisão e nunca recompra", async () => {
    const { db, t } = fakeDb(paid());
    const buy = vi.fn(async () => {
      throw new Error("timeout");
    });
    expect(await fulfillSupplierOrder(db, "o1", { buy })).toBe("review");
    await fulfillSupplierOrder(db, "o1", { buy });
    expect(buy).toHaveBeenCalledTimes(1);
    expect(t["clonezin_purchases"]![0]!["status"]).toBe("review");
  });
});
