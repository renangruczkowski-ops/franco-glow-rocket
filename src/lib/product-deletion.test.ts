import { describe, expect, it } from "vitest";
import {
  cascadedLabels,
  classifyDeletion,
  dependentLabels,
  type DeletionCounts,
} from "./product-deletion";

const zero: DeletionCounts = {
  orders: 0,
  deliveries: 0,
  reservations: 0,
  soldUnits: 0,
  orderMovements: 0,
  units: 0,
  batches: 0,
  movements: 0,
  images: 0,
  favorites: 0,
  couponRules: 0,
  formats: 0,
};

describe("classifyDeletion", () => {
  it("produto sem nenhum vínculo é exclusão definitiva", () => {
    expect(classifyDeletion(zero).status).toBe("clean");
  });

  it("produto com lote/unidades limpos exige confirmação de remoção conjunta", () => {
    const r = classifyDeletion({ ...zero, batches: 1, units: 4, movements: 2 });
    expect(r.status).toBe("dependents");
  });

  it("pedido encerrado permite apagar com confirmação de histórico", () => {
    expect(classifyDeletion({ ...zero, orders: 1 }).status).toBe("history");
  });

  it("unidade vendida ou entrega concluída exige confirmação de histórico", () => {
    expect(classifyDeletion({ ...zero, soldUnits: 1 }).status).toBe("history");
    expect(classifyDeletion({ ...zero, deliveries: 2 }).status).toBe("history");
  });

  it("reserva encerrada e movimentação ligada a pedido exigem confirmação de histórico", () => {
    expect(classifyDeletion({ ...zero, reservations: 1 }).status).toBe("history");
    expect(classifyDeletion({ ...zero, units: 3, orderMovements: 1 }).status).toBe("history");
  });

  it("reserva ativa ou entrega pendente bloqueiam a exclusão", () => {
    expect(classifyDeletion({ ...zero, orders: 1, activeReservations: 1 }).status).toBe(
      "archive_only",
    );
    expect(classifyDeletion({ ...zero, orders: 1, pendingDeliveries: 1 }).status).toBe(
      "archive_only",
    );
  });

  it("pedido de produção pago aparece nos motivos", () => {
    expect(classifyDeletion({ ...zero, orders: 3, realOrders: 2 }).reasons[0]).toContain(
      "2 de produção pago(s)",
    );
  });

  it("movimentações sem pedido não bloqueiam: são removidas junto", () => {
    expect(classifyDeletion({ ...zero, units: 3, movements: 3 }).status).toBe("dependents");
  });

  it("imagens/favoritos/cupons/formato não bloqueiam a exclusão, mas são listados", () => {
    const c = { ...zero, images: 2, favorites: 5, couponRules: 1, formats: 1 };
    expect(classifyDeletion(c).status).toBe("clean");
    expect(cascadedLabels(c)).toEqual([
      "2 imagem(ns)",
      "5 favorito(s) de clientes",
      "1 regra(s) de cupom",
      "1 formato(s) de unidades",
    ]);
  });

  it("dependentLabels lista lote, unidades e movimentações", () => {
    expect(dependentLabels({ ...zero, batches: 2, units: 9, movements: 4 })).toEqual([
      "2 lote(s)",
      "9 unidade(s)",
      "4 movimentação(ões) de estoque",
    ]);
  });

  it("motivos da restrição são descritos para a tela", () => {
    const r = classifyDeletion({ ...zero, orders: 3, soldUnits: 2 });
    expect(r.reasons.join(" ")).toContain("pedido");
    expect(r.reasons.join(" ")).toContain("vendida");
  });
});
