import { describe, expect, it } from "vitest";
import { pixDeadlineState, ORDER_PIX_TTL_MS } from "./asaas-sandbox.server";

const created = "2026-10-07T20:00:00.000Z";
const t0 = new Date(created).getTime();

describe("prazo do PIX Asaas de teste (3 min, sem tolerância)", () => {
  it("prazo é de 3 minutos", () => expect(ORDER_PIX_TTL_MS).toBe(180_000));
  it("dentro do prazo não vence", () =>
    expect(pixDeadlineState(created, t0 + 179_000).expired).toBe(false));
  it("um segundo após o prazo já é tardio (sem minuto extra)", () => {
    const s = pixDeadlineState(created, t0 + 181_000);
    expect(s.expired).toBe(true);
    expect(s.late).toBe(true);
  });
});

import { paymentIsLate } from "./asaas-sandbox.server";
describe("prova do prazo (sem horário de pagamento do Asaas)", () => {
  const deadline = t0 + 180_000;
  it("pago e relido até o prazo → no prazo", () =>
    expect(paymentIsLate({ deadline, now: t0 + 179_000 })).toBe(false));
  it("relido pago só depois do prazo → revisão manual", () =>
    expect(paymentIsLate({ deadline, now: t0 + 181_000 })).toBe(true));
});
