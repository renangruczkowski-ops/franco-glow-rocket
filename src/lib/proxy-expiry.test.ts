import { describe, expect, it } from "vitest";
import { PROXY_EXPIRY_CUTOFF, isAfterExpiryCutoff, shouldCancelNoPixOrder } from "./proxy-expiry";

const cut = Date.parse(PROXY_EXPIRY_CUTOFF);
const iso = (ms: number) => new Date(ms).toISOString();

describe("vencimento de pedidos de Proxy", () => {
  it("cancela pedido sem PIX depois de 3 minutos", () => {
    expect(
      shouldCancelNoPixOrder(
        { status: "awaiting_payment", created_at: iso(cut + 1000), fulfillmentState: null },
        cut + 1000 + 181_000,
      ),
    ).toBe(true);
  });
  it("não cancela pedido sem PIX antes de 3 minutos", () => {
    expect(
      shouldCancelNoPixOrder(
        { status: "awaiting_payment", created_at: iso(cut + 1000), fulfillmentState: null },
        cut + 1000 + 179_000,
      ),
    ).toBe(false);
  });
  it("não toca pedidos antigos, anteriores ao corte (limpeza só com autorização)", () => {
    expect(
      shouldCancelNoPixOrder(
        { status: "awaiting_payment", created_at: "2026-10-07T06:26:29Z", fulfillmentState: null },
        Date.parse("2026-11-01T00:00:00Z"),
      ),
    ).toBe(false);
    expect(isAfterExpiryCutoff("2026-10-07T11:31:12Z")).toBe(false); // PX-001013 (PIX Sicoob antigo)
    expect(isAfterExpiryCutoff(iso(cut + 1))).toBe(true);
  });
  it("pedido com PIX não é cancelado pela regra sem PIX (vai para a conferência no banco)", () => {
    expect(
      shouldCancelNoPixOrder(
        {
          status: "awaiting_payment",
          created_at: iso(cut + 1000),
          fulfillmentState: "awaiting_payment",
        },
        cut + 999_999,
      ),
    ).toBe(false);
  });
  it("nunca toca pedido pago, entregue ou entregue manualmente (PX-001016)", () => {
    for (const status of ["active", "payment_confirmed", "cancelled"]) {
      expect(
        shouldCancelNoPixOrder(
          { status, created_at: iso(cut + 1000), fulfillmentState: null },
          cut + 999_999,
        ),
      ).toBe(false);
    }
    expect(
      shouldCancelNoPixOrder(
        {
          status: "active",
          created_at: "2026-10-20T22:39:15Z",
          fulfillmentState: "manual_delivered",
        },
        cut + 999_999,
      ),
    ).toBe(false);
  });
});
