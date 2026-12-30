import { describe, expect, it, vi } from "vitest";
import { syncSupplierStock } from "./clonezin.server";

describe("Estoque Perfil Real Antigo", () => {
  it("restaura as 1612 unidades do fornecedor sem comprar", async () => {
    let stock = 0;
    const update = vi.fn((value: { stock: number }) => ({
      eq: async () => {
        stock = value.stock;
        return { error: null };
      },
    }));
    const db = {
      from: (table: string) =>
        table === "products"
          ? { update }
          : {
              select: () => ({ eq: () => ({ eq: async () => ({ count: 0, error: null }) }) }),
            },
    } as never;
    const fetcher = vi.fn(async (url: unknown, init?: RequestInit) => {
      expect(String(url)).toContain("/udc_shopclone/api/product.php?product=4302");
      expect(init?.method).toBe("GET");
      return new Response(
        JSON.stringify({ status: "success", product: [{ id: 4302, amount: 1612 }] }),
      );
    });
    expect(
      await syncSupplierStock(db, 279, {
        gatewayKey: "test",
        connectionKey: "test",
        fetcher: fetcher as typeof fetch,
      }),
    ).toBe(1612);
    expect(stock).toBe(1612);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
