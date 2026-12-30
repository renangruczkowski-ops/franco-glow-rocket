import { describe, expect, it, vi } from "vitest";
import { syncAllSupplierStock } from "./clonezin.server";

function fakeDb() {
  const writes: Array<{ stock: number }> = [];
  const db = {
    from: (table: string) =>
      table === "products"
        ? {
            update: (value: { stock: number }) => ({
              eq: async () => {
                writes.push(value);
                return { error: null };
              },
            }),
          }
        : { select: () => ({ eq: () => ({ eq: async () => ({ count: 0, error: null }) }) }) },
  } as never;
  return { db, writes };
}
const opts = (fetcher: unknown) => ({
  gatewayKey: "test",
  connectionKey: "test",
  fetcher: fetcher as typeof fetch,
});

describe("Rotina periódica de estoque dos fornecedores", () => {
  it("nunca usa redirect 'error' (rejeitado pelo servidor publicado) nem chama compra", async () => {
    const { db } = fakeDb();
    const fetcher = vi.fn(async (url: unknown, init?: RequestInit) => {
      expect(init?.redirect).not.toBe("error");
      expect(init?.method).toBe("GET");
      expect(String(url)).not.toContain("buy_product");
      return String(url).includes("udc_shopclone")
        ? new Response(JSON.stringify({ status: "success", product: [{ id: 4302, amount: 1612 }] }))
        : new Response("{}", { status: 500 });
    });
    await syncAllSupplierStock(db, opts(fetcher));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("falha do fornecedor preserva o último estoque e registra o motivo", async () => {
    const { db, writes } = fakeDb();
    const fetcher = vi.fn(async () => new Response("", { status: 302 }));
    const out = await syncAllSupplierStock(db, opts(fetcher));
    expect(writes).toHaveLength(0);
    expect(out).toEqual([
      { productId: 278, status: "unavailable", reason: "http_302" },
      { productId: 279, status: "unavailable", reason: "http_302" },
    ]);
  });

  it("falha de rede vira motivo 'network' sem gravar estoque", async () => {
    const { db, writes } = fakeDb();
    const out = await syncAllSupplierStock(
      db,
      opts(
        vi.fn(async () => {
          throw new TypeError("Invalid redirect value");
        }),
      ),
    );
    expect(writes).toHaveLength(0);
    expect(out.every((o) => o.status === "unavailable" && o.reason === "network")).toBe(true);
  });

  it("grava 1612 para o Perfil Real Antigo quando o fornecedor responde", async () => {
    const { db, writes } = fakeDb();
    const fetcher = vi.fn(async (url: unknown) =>
      String(url).includes("udc_shopclone")
        ? new Response(JSON.stringify({ status: "success", product: [{ id: 4302, amount: 1612 }] }))
        : new Response("{}", { status: 503 }),
    );
    const out = await syncAllSupplierStock(db, opts(fetcher));
    expect(out).toContainEqual({ productId: 279, status: "updated", stock: 1612 });
    expect(out).toContainEqual({ productId: 278, status: "unavailable", reason: "http_503" });
    expect(writes).toEqual([{ stock: 1612 }]);
  });
});
