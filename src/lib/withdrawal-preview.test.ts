import { describe, expect, it } from "vitest";
import { previewWithdrawalNotice } from "./withdrawal-preview";

describe("retirada após compra — simulação sem pagamentos", () => {
  it("não avisa retirada antes da compra", () => {
    expect(previewWithdrawalNotice("before_purchase", "withdrawal")).toBe(false);
  });
  it("avisa retirada após pagamento confirmado sem estoque pronto", () => {
    expect(previewWithdrawalNotice("confirmed", "withdrawal")).toBe(true);
  });
  it("preserva entrega pronta sem aviso de retirada", () => {
    expect(previewWithdrawalNotice("confirmed", "ready")).toBe(false);
  });
  it("não trata pagamento pendente como confirmado", () => {
    expect(previewWithdrawalNotice("awaiting_payment", "withdrawal")).toBe(false);
  });
  it("não confunde estoque desconhecido com retirada", () => {
    expect(previewWithdrawalNotice("confirmed", "unknown")).toBe(false);
  });
});
