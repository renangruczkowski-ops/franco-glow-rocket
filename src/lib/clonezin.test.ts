import { describe, expect, it, vi } from "vitest";
import {
  CLONEZIN_PRICE_CENTS,
  CLONEZIN_PRODUCT_ID,
  clonezinCatalogDraft,
  parseClonezinProduct,
  validateClonezinUnits,
} from "./clonezin";
import { readClonezinProduct } from "./clonezin.server";

const fixture = {
  status: "success",
  product: [
    {
      id: 49250,
      name: "Instagram IT2",
      price: 2612.5,
      amount: 676,
      min: 1,
      max: 1000000,
      description: "fornecedor",
    },
  ],
};

describe("Clonezin — preparação sem compras", () => {
  it("usa produto 49250", () => {
    expect(CLONEZIN_PRODUCT_ID).toBe(49250);
    expect(() =>
      parseClonezinProduct({ ...fixture, product: [{ ...fixture.product[0], id: 123 }] }),
    ).toThrow();
  });
  it("vende por R$ 1,99 sem converter custo do fornecedor", () => {
    expect(CLONEZIN_PRICE_CENTS).toBe(199);
    expect(parseClonezinProduct(fixture).priceCents).toBe(199);
    expect(clonezinCatalogDraft("Instagram IT2").priceCents).toBe(199);
  });
  it("prepara cadastro oculto e inativo sem inventar estoque digital", () => {
    expect(clonezinCatalogDraft("Instagram IT2")).toMatchObject({
      active: false,
      visible: false,
      stock: 0,
      deliveryType: "api",
      sourceType: "api",
    });
  });
  it("retorna estoque atual sem expor custo ou campos arbitrários", () => {
    const product = parseClonezinProduct(fixture);
    expect(product.available).toBe(676);
    expect(product).not.toHaveProperty("price");
    expect(product).not.toHaveProperty("description");
  });
  it("recusa falhas declaradas e limites inválidos", () => {
    expect(() => parseClonezinProduct({ ...fixture, status: "error" })).toThrow();
    expect(() =>
      parseClonezinProduct({ ...fixture, product: [{ ...fixture.product[0], min: 3, max: 1 }] }),
    ).toThrow();
  });
  it("faz somente GET pelo conector com resposta simulada", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(fixture)));
    const product = await readClonezinProduct({
      gatewayKey: "simulated-gateway",
      connectionKey: "simulated-connection",
      fetcher,
    });
    expect(product.externalId).toBe(49250);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      "https://connector-gateway.lovable.dev/udc_clonezin/api/product.php?product=49250",
    );
    // workerd (site publicado) só aceita "follow"/"manual"; "error" fazia toda consulta periódica falhar.
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: "GET", redirect: "manual" });
  });
  it("recusa conexão não configurada antes de qualquer transporte", async () => {
    const fetcher = vi.fn();
    await expect(
      readClonezinProduct({ gatewayKey: "", connectionKey: "", fetcher }),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("não repete uma consulta com falha de transporte", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("simulated timeout"));
    await expect(
      readClonezinProduct({ gatewayKey: "simulation", connectionKey: "simulation", fetcher }),
    ).rejects.toThrow("Não foi possível consultar");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("não expõe corpo de erro do fornecedor", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response("provider private body", { status: 401 }));
    await expect(
      readClonezinProduct({ gatewayKey: "simulation", connectionKey: "simulation", fetcher }),
    ).rejects.toThrow("HTTP 401");
  });
  it("valida quantidade exata e quatro campos sem modificar unidades", () => {
    const unit = "example-id|example-password|example-2fa|example-cookie";
    expect(
      validateClonezinUnits({ status: "success", trans_id: "simulated-order", data: [unit] }, 1)
        .units,
    ).toEqual([unit]);
    expect(() =>
      validateClonezinUnits({ status: "success", trans_id: "simulated-order", data: [unit] }, 2),
    ).toThrow();
  });
  it("recusa o exemplo de dois campos e unidades repetidas", () => {
    expect(() =>
      validateClonezinUnits(
        { status: "success", trans_id: "simulated-order", data: ["example-id|example-2fa"] },
        1,
      ),
    ).toThrow();
    expect(() =>
      validateClonezinUnits(
        {
          status: "success",
          trans_id: "simulated-order",
          data: ["example-id|p|t|c", "example-id|p|t|c"],
        },
        2,
      ),
    ).toThrow();
  });
});
