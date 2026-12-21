import { describe, expect, it } from "vitest";
import { cartTotalReais, type CartLine } from "./cart-utils";
import type { Product } from "./catalog";

function line(id: number, price: number, quantity: number): CartLine {
  return { product: { id, price } as Product, quantity };
}

describe("total do carrinho em reais", () => {
  it("mantém o preço base quando nenhuma faixa de desconto é atingida", () => {
    // API 250 (#213): preço base R$129,90; faixa só a partir de 10 unidades.
    expect(cartTotalReais([line(213, 129.9, 3)])).toBeCloseTo(389.7, 2);
  });

  it("aplica a faixa de desconto ao total em 10 unidades (não multiplica centavos)", () => {
    // 10+ = R$117,90/unidade → R$1.179,00, e não R$117.900.
    expect(cartTotalReais([line(213, 129.9, 10)])).toBeCloseTo(1179, 2);
  });

  it("soma produtos com faixas diferentes sem inflar o total", () => {
    // #216 (Drop ADS Premium, sob encomenda) 20un a R$102,90 = 2058 · #213 10un a R$117,90 = 1179.
    expect(cartTotalReais([line(216, 129.9, 20), line(213, 129.9, 10)])).toBeCloseTo(3237, 2);
  });

  it("produtos sem faixa usam apenas o preço base", () => {
    expect(cartTotalReais([line(999, 19.9, 7)])).toBeCloseTo(139.3, 2);
  });
});
