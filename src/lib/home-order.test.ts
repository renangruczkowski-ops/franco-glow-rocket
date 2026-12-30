import { describe, expect, it } from "vitest";
import { moveItem, parseHomeOrder } from "./home-order";

describe("ordem da Home", () => {
  it("usa a ordem padrão quando não há valor salvo", () => {
    expect(parseHomeOrder(null)).toEqual(["ativos", "mais-vendidos", "venda-conosco", "bms"]);
  });
  it("respeita a ordem salva, remove inválidos/duplicados e completa faltantes", () => {
    expect(parseHomeOrder("bms,xx,bms,ativos")).toEqual([
      "bms",
      "ativos",
      "mais-vendidos",
      "venda-conosco",
    ]);
  });
  it("move itens sem sair dos limites", () => {
    expect(moveItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});
