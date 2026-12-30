import { describe, expect, it } from "vitest";
import { classifyBatchRemoval, isFinalReservation } from "./batch-removal";

const base = {
  units: 3,
  historyUnits: 0,
  reservations: 0,
  activeReservations: 0,
  deliveries: 0,
  pendingDeliveries: 0,
  orders: 0,
  realOrders: 0,
};

describe("exclusão de lote inteiro", () => {
  it("lote com unidades vendidas, reservas encerradas e entregas pode ser apagado com confirmação extra", () => {
    const r = classifyBatchRemoval({
      ...base,
      historyUnits: 3,
      reservations: 1,
      deliveries: 1,
      orders: 1,
    });
    expect(r.removable).toBe(true);
    expect(r.hasHistory).toBe(true);
  });
  it("reserva ativa bloqueia a exclusão", () => {
    expect(
      classifyBatchRemoval({ ...base, reservations: 1, activeReservations: 1 }).removable,
    ).toBe(false);
  });
  it("entrega pendente bloqueia a exclusão", () => {
    expect(classifyBatchRemoval({ ...base, deliveries: 1, pendingDeliveries: 1 }).removable).toBe(
      false,
    );
  });
  it("lote sem histórico não pede confirmação extra", () => {
    expect(classifyBatchRemoval(base).hasHistory).toBe(false);
  });
  it("reservas consumidas e expiradas são encerradas; ativas não", () => {
    expect(isFinalReservation("consumed")).toBe(true);
    expect(isFinalReservation("expired")).toBe(true);
    expect(isFinalReservation("active")).toBe(false);
  });
});
