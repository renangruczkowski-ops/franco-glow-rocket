import { describe, expect, it } from "vitest";
import { summarizeRevenue } from "./finance-metrics";

const base = {
  created_at: "2026-10-10T10:00:00Z",
  payment_status: "confirmed",
  status: "completed",
  environment: "production",
};

describe("summarizeRevenue", () => {
  it("conta pagamento confirmado (não 'paid') de Produção", () => {
    const r = summarizeRevenue([
      { ...base, id: "a", total_cents: 1000 },
      { ...base, id: "b", total_cents: 500, payment_status: "paid" },
    ]);
    expect(r.revenueCents).toBe(1000);
  });
  it("exclui sandbox, cancelados e compras marcadas como teste", () => {
    const r = summarizeRevenue([
      { ...base, id: "s", total_cents: 900, environment: "sandbox" },
      { ...base, id: "c", total_cents: 900, status: "cancelled" },
      { ...base, id: "t", total_cents: 900, benefit_snapshot: { test_purchase: true } },
      { ...base, id: "w", total_cents: 900, benefit_snapshot: { paid_with: "sandbox_wallet" } },
    ]);
    expect(r.revenueCents).toBe(0);
    expect(r.paidOrders).toBe(0);
  });
  it("conta o mesmo pedido uma vez e desconta estorno vinculado", () => {
    const o = { ...base, id: "x", total_cents: 2000 };
    const r = summarizeRevenue(
      [o, o],
      [
        { reference_id: "x", real_amount_cents: -500 },
        { reference_id: "outro", real_amount_cents: -999 },
      ],
    );
    expect(r.paidOrders).toBe(1);
    expect(r.revenueCents).toBe(1500);
  });
});

import {
  isTestAccount as _ta,
  isTestProduct as _tp,
  summarizeRevenue as _sr,
} from "@/lib/finance-metrics";
describe("só dados reais", () => {
  it("contas da equipe, QA e com nome de teste ficam fora", () => {
    expect(_ta({ username: "gm2811", staff: true })).toBe(true);
    expect(_ta({ username: "qa.comum" })).toBe(true);
    expect(_ta({ username: "guilhermeteste" })).toBe(true);
    expect(_ta({ username: "francomobiletestes" })).toBe(true);
    expect(_ta({ username: "gmh2811" })).toBe(true); // confirmada pelo dono como teste (24/out/2026)
    expect(_ta({ username: "atend.francocontingencia" })).toBe(true); // confirmada pelo dono como equipe (24/out/2026)
    expect(_ta({ username: "Tr3company" })).toBe(false);
  });
  it("produtos de teste ficam fora; produtos reais contam", () => {
    expect(_tp({ name: "[TESTE] Perfil Facebook aquecido" })).toBe(true);
    expect(_tp({ name: "TST0910" })).toBe(true);
    expect(_tp({ name: "Asaas Sandbox" })).toBe(true);
    expect(_tp({ name: "BM280 3 C-A" })).toBe(false);
    expect(_tp({ name: "Real", is_sandbox: true })).toBe(true);
  });
  it("pedido marcado como teste não entra na receita", () => {
    const base = {
      created_at: "2026-10-20",
      payment_status: "confirmed",
      status: "completed",
      environment: "production",
    };
    const r = _sr([
      { ...base, id: "a", total_cents: 1790 },
      { ...base, id: "b", total_cents: 4000, test_reason: "test_account" },
    ]);
    expect(r.revenueCents).toBe(1790);
    expect(r.paidOrders).toBe(1);
  });
  it("pedido de brinde (cortesia R$ 0) não conta como pedido pago", () => {
    const base = {
      created_at: "2026-11-23",
      payment_status: "confirmed",
      status: "completed",
      environment: "production",
    };
    const r = _sr([
      { ...base, id: "a", total_cents: 9960 },
      {
        ...base,
        id: "b",
        total_cents: 0,
        benefit_snapshot: { provider: "courtesy", courtesy: true },
      },
    ]);
    expect(r.paidOrders).toBe(1);
    expect(r.revenueCents).toBe(9960);
  });
});
