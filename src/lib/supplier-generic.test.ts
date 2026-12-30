import { describe, expect, it } from "vitest";
import { SUPPLIERS, sicoobOnlyFor, validateGenericUnits } from "./clonezin.server";

describe("fornecedor Perfil Real Antigo (#279)", () => {
  it("usa o produto 4302 do Shopclone", () => {
    expect(SUPPLIERS[279]?.externalId).toBe(4302);
    expect(SUPPLIERS[279]?.connector).toBe("udc_shopclone");
  });
  it("entrega exatamente o que o fornecedor mandou, mesmo em outro formato (decisão do dono)", () => {
    // quantidade menor que a comprada: entrega o que veio, sem travar
    expect(
      validateGenericUnits({ status: "success", trans_id: "t1", data: ["a"] }, 2).units,
    ).toEqual(["a"]);
    // linhas repetidas ou vazias no meio: preserva as reais
    expect(
      validateGenericUnits({ status: "success", trans_id: "t1", data: ["a", "a", " "] }, 2).units,
    ).toEqual(["a", "a"]);
    // data em texto: uma unidade por linha
    expect(
      validateGenericUnits({ status: "success", trans_id: "t1", data: "a|b\nc|d" }, 2).units,
    ).toEqual(["a|b", "c|d"]);
    // sem data aproveitável: o corpo inteiro vira uma única unidade, nada se perde
    expect(validateGenericUnits({ status: "success", trans_id: "t1" }, 1).units).toEqual([
      JSON.stringify({ status: "success", trans_id: "t1" }),
    ]);
    // recusa só quando o fornecedor responde erro (nada foi entregue)
    expect(() =>
      validateGenericUnits({ status: "error", msg: "insufficient balance" }, 1),
    ).toThrow();
  });
  it("PIX só Sicoob: Instagram sempre; #279 só com o interruptor ligado", async () => {
    const db = (value: string | null) =>
      ({
        from: () => ({
          select: () => ({ in: async () => ({ data: value === null ? [] : [{ value }] }) }),
        }),
      }) as never;
    expect(await sicoobOnlyFor(db(null), [278])).toBe(true);
    expect(await sicoobOnlyFor(db(null), [279])).toBe(false);
    expect(await sicoobOnlyFor(db("false"), [279])).toBe(false);
    expect(await sicoobOnlyFor(db("true"), [279])).toBe(true);
  });
});
