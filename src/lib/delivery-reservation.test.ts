import { describe, expect, it } from "vitest";
import { productsNeedingReservation } from "./delivery-reservation";

const line = (product_id: number, quantity: number) => ({ product_id, quantity });

describe("reserva de unidades na compra", () => {
  it("entrega automaticamente o ativo sob encomenda que tem unidades prontas (#216 com 12 unidades, 1 no carrinho)", () => {
    const digital = new Set([216]);
    expect(productsNeedingReservation([line(216, 1)], digital, new Map([[216, 12]]))).toEqual(
      new Set([216]),
    );
  });

  it("soma a quantidade de todas as linhas do mesmo produto (#216: 6 + 6 com 12 unidades)", () => {
    const digital = new Set([216]);
    expect(
      productsNeedingReservation([line(216, 6), line(216, 6)], digital, new Map([[216, 12]])),
    ).toEqual(new Set([216]));
  });

  it("não reserva quando faltam unidades e mantém a retirada no atendimento (#216 com 2 unidades para 3)", () => {
    const digital = new Set([216]);
    expect(productsNeedingReservation([line(216, 3)], digital, new Map([[216, 2]]))).toEqual(
      new Set(),
    );
  });

  it("mantém o produto sob encomenda sem estoque comprável e sem reserva (#222 sem unidades)", () => {
    const digital = new Set([222]);
    expect(productsNeedingReservation([line(222, 1)], digital, new Map())).toEqual(new Set());
  });

  it("mantém reserva obrigatória nos demais produtos digitais mesmo sem unidade, para recusar a venda", () => {
    const digital = new Set([278]);
    expect(productsNeedingReservation([line(278, 1)], digital, new Map())).toEqual(new Set([278]));
  });

  it("ignora produto que não é de estoque digital", () => {
    expect(productsNeedingReservation([line(999, 1)], new Set(), new Map([[999, 5]]))).toEqual(
      new Set(),
    );
  });
});
