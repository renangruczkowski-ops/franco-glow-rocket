import { describe, expect, it } from "vitest";
import {
  PERFIL_ANTIGO_PRODUCT_ID,
  SUPPLIERS,
  readSupplierProduct,
  validateGenericUnits,
} from "./clonezin.server";

/**
 * Exemplos SEM credenciais: todas as chamadas usam um fetcher falso que devolve
 * respostas no formato documentado (screenshot do painel do fornecedor + mesma
 * estrutura da API do Clonezin). Nenhuma chamada real de rede é feita.
 */

// Formato documentado do GET product.php?product=4302: lista "product" com id e amount.
const exemploDetalhesProduto = {
  status: "success",
  product: [{ id: 4302, name: "S141 1000x Brazil No2FA 0.30 FR Live", amount: 1000, price: 0.3 }],
};

// Formato documentado do POST buy_product: trans_id + uma unidade por item de data.
const exemploCompra = (quantidade: number) => ({
  status: "success",
  trans_id: "SC-EXEMPLO-0001",
  data: Array.from(
    { length: quantidade },
    (_, i) => `10000${i + 1}|SenhaExemplo${i + 1}|2FAEXEMPLO${i + 1}|cookie=exemplo${i + 1}`,
  ),
});

const opcoes = {
  gatewayKey: "chave-falsa",
  connectionKey: "conexao-falsa",
  fetcher: (async () =>
    new Response(JSON.stringify(exemploDetalhesProduto), { status: 200 })) as typeof fetch,
};

describe("formato de entrega do fornecedor (exemplos sem credenciais)", () => {
  it("GET de detalhes: lê id e amount da lista product", async () => {
    const cfg = SUPPLIERS[PERFIL_ANTIGO_PRODUCT_ID]!;
    const lido = await readSupplierProduct(cfg, opcoes);
    expect(lido).toEqual({ available: 1000 });
  });

  it("GET de detalhes: recusa id diferente ou amount inválido", async () => {
    const cfg = SUPPLIERS[PERFIL_ANTIGO_PRODUCT_ID]!;
    const falso = (async () =>
      new Response(JSON.stringify({ status: "success", product: [{ id: 999, amount: 10 }] }), {
        status: 200,
      })) as typeof fetch;
    await expect(readSupplierProduct(cfg, { ...opcoes, fetcher: falso })).rejects.toThrow();
    const semAmount = (async () =>
      new Response(JSON.stringify({ status: "success", product: [{ id: 4302 }] }), {
        status: 200,
      })) as typeof fetch;
    await expect(readSupplierProduct(cfg, { ...opcoes, fetcher: semAmount })).rejects.toThrow();
  });

  it("POST de compra: uma unidade completa por item de data, campos preservados", () => {
    const { transactionId, units } = validateGenericUnits(exemploCompra(3), 3);
    expect(transactionId).toBe("SC-EXEMPLO-0001");
    expect(units).toHaveLength(3);
    expect(units[0]).toBe("100001|SenhaExemplo1|2FAEXEMPLO1|cookie=exemplo1");
    expect(units[2]?.split("|")).toHaveLength(4);
  });

  it("POST de compra: formato divergente não trava — entrega o que veio (decisão do dono)", () => {
    // quantidade a menos: entrega as duas que vieram
    expect(
      validateGenericUnits({ status: "success", trans_id: "t", data: exemploCompra(2).data }, 3)
        .units,
    ).toHaveLength(2);
    // data em texto: uma unidade por linha
    expect(
      validateGenericUnits({ status: "success", trans_id: "t", data: "u1|s1\nu2|s2" }, 2).units,
    ).toEqual(["u1|s1", "u2|s2"]);
    // sem data: o corpo inteiro é preservado como única unidade
    const semData = { status: "success", trans_id: "t" };
    expect(validateGenericUnits(semData, 1).units).toEqual([JSON.stringify(semData)]);
    // recusa apenas quando o fornecedor responde erro
    expect(() =>
      validateGenericUnits({ status: "error", msg: "insufficient balance" }, 1),
    ).toThrow();
  });

  it("resposta não-JSON vira erro claro, não entrega parcial", async () => {
    const cfg = SUPPLIERS[PERFIL_ANTIGO_PRODUCT_ID]!;
    const texto = (async () => new Response("<html>login</html>", { status: 200 })) as typeof fetch;
    await expect(readSupplierProduct(cfg, { ...opcoes, fetcher: texto })).rejects.toThrow(
      /inválid/i,
    );
  });
});
