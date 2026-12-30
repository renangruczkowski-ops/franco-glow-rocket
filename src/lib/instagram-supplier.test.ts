import { describe, expect, it, vi } from "vitest";
import { SUPPLIERS, syncSupplierStock } from "./clonezin.server";

describe("Instagram: formato do fornecedor e estoque", () => {
  it("aceita o formato do fornecedor sem exigir quatro campos", () => {
    const cfg = SUPPLIERS[278];
    if (!cfg) throw new Error("Instagram ausente");
    expect(
      cfg.validate({ status: "success", data: ["perfil-exemplo;email-exemplo"] }, 1).units,
    ).toEqual(["perfil-exemplo;email-exemplo"]);
    expect(() => cfg.validate({ status: "error" }, 1)).toThrow();
  });

  it("acompanha redução, aumento e estoque zero sem comprar", async () => {
    let stock = 500;
    let supplier = 100;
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
    const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect(init?.method).toBe("GET");
      return new Response(
        JSON.stringify({
          status: "success",
          product: [{ id: 49250, name: "Instagram", amount: supplier, min: 1, max: 1000 }],
        }),
      );
    });
    const options = {
      gatewayKey: "falso",
      connectionKey: "falso",
      fetcher: fetcher as typeof fetch,
    };
    expect(await syncSupplierStock(db, 278, options)).toBe(100);
    expect(stock).toBe(100);
    supplier = 30;
    expect(await syncSupplierStock(db, 278, options)).toBe(30);
    expect(stock).toBe(30);
    supplier = 180;
    expect(await syncSupplierStock(db, 278, options)).toBe(180);
    expect(stock).toBe(180);
    supplier = 0;
    expect(await syncSupplierStock(db, 278, options)).toBe(0);
    expect(stock).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("não inventa estoque zero quando a chave é recusada", async () => {
    const update = vi.fn();
    const db = { from: () => ({ update }) } as never;
    const fetcher = (async () => new Response("chave inválida", { status: 401 })) as typeof fetch;
    expect(
      await syncSupplierStock(db, 278, { gatewayKey: "falso", connectionKey: "falso", fetcher }),
    ).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });
});
