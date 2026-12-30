import { describe, expect, it } from "vitest";
import {
  balanceLevel,
  decideBalanceAlert,
  parseSupplierBalanceCents,
  shouldCheckBalance,
} from "./proxy-balance-alert";

const H = 60 * 60 * 1000;
const T0 = Date.parse("2026-11-09T19:00:00Z");

describe("alerta de saldo da Proxy", () => {
  it("lê o saldo do fornecedor em reais", () => {
    expect(parseSupplierBalanceCents({ data: { balance: 0.43, currency: "BRL" } })).toBe(43);
    expect(parseSupplierBalanceCents({ data: { balance: "120.50" } })).toBe(12050);
    expect(parseSupplierBalanceCents({ data: { balance: 10, currency: "USD" } })).toBeNull();
    expect(parseSupplierBalanceCents({})).toBeNull();
  });

  it("abaixo de R$ 100 é baixo; abaixo de R$ 17,60 acabou", () => {
    expect(balanceLevel(10_000)).toBe("ok");
    expect(balanceLevel(9_999)).toBe("low");
    expect(balanceLevel(1_760)).toBe("low");
    expect(balanceLevel(1_759)).toBe("empty");
  });

  it("consulta o saldo no máximo a cada 30 minutos", () => {
    expect(shouldCheckBalance(null, T0)).toBe(true);
    expect(shouldCheckBalance({ checked_at: new Date(T0 - 29 * 60_000).toISOString() }, T0)).toBe(
      false,
    );
    expect(shouldCheckBalance({ checked_at: new Date(T0 - 30 * 60_000).toISOString() }, T0)).toBe(
      true,
    );
  });

  it("avisa na primeira vez que fica baixo", () => {
    expect(decideBalanceAlert(null, 5_000, T0).alert).toBe(true);
  });

  it("não repete o aviso antes de 12 horas", () => {
    const state = {
      alerted_at: new Date(T0 - 11 * H).toISOString(),
      alerted_level: "low" as const,
    };
    expect(decideBalanceAlert(state, 5_000, T0).alert).toBe(false);
    expect(decideBalanceAlert(state, 5_000, T0 + H).alert).toBe(true);
  });

  it("avisa na hora quando o saldo passa de baixo para acabou", () => {
    const state = { alerted_at: new Date(T0 - H).toISOString(), alerted_level: "low" as const };
    expect(decideBalanceAlert(state, 43, T0).alert).toBe(true);
  });

  it("depois da recarga não avisa e volta a avisar se cair de novo", () => {
    const state = { alerted_at: new Date(T0 - H).toISOString(), alerted_level: "low" as const };
    const refilled = decideBalanceAlert(state, 50_000, T0);
    expect(refilled.alert).toBe(false);
    expect(refilled.next.alerted_at).toBeNull();
    expect(decideBalanceAlert(refilled.next, 5_000, T0 + 60_000).alert).toBe(true);
  });
});
