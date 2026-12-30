import { describe, expect, it } from "vitest";
import {
  centsToBrl,
  legacyCustomersCsv,
  legacyOrdersCsv,
  legacySearchTerm,
  mapLegacyCustomer,
  mapLegacyOrder,
  pageRange,
} from "@/lib/legacy-history";

describe("histórico recuperado", () => {
  it("pagina sem índices negativos", () => {
    expect(pageRange(1, 25)).toEqual({ from: 0, to: 24 });
    expect(pageRange(3, 25)).toEqual({ from: 50, to: 74 });
    expect(pageRange(-4, 25)).toEqual({ from: 0, to: 24 });
    expect(pageRange(Number.NaN, 25)).toEqual({ from: 0, to: 24 });
  });
  it("busca nunca vira sintaxe de filtro", () => {
    expect(legacySearchTerm("a%,b_(c)*\"d'")).toBe("a b cd");
    expect(legacySearchTerm("x".repeat(500)).length).toBe(120);
  });
  it("formata centavos e preserva ausência", () => {
    expect(centsToBrl(12345)).toContain("123,45");
    expect(centsToBrl(null)).toBe("—");
  });
  it("mapeia bigint textual do banco para número", () => {
    const c = mapLegacyCustomer({
      id: "1",
      source_key: "k",
      source_position: 3,
      display_name: "Ana",
      email_normalized: "a@x.com",
      status: "active",
      status_original: "Ativo",
      total_displayed_cents: "1500",
      source_ref: null,
      auth_link: "none",
      updated_at: "2026-01-01T00:00:00Z",
    });
    expect(c.totalCents).toBe(1500);
    const o = mapLegacyOrder({
      id: "1",
      source_key: "k",
      order_number: "10",
      status_original: "completed",
      payment_original: "paid",
      payment_method: "pix",
      total_cents: "990",
      environment: "production",
      ordered_at: null,
      ordered_at_original: "",
      customer_email_normalized: null,
      email_link_proof: null,
    });
    expect(o.totalCents).toBe(990);
  });
  it("CSV neutraliza fórmulas e não inventa vínculo", () => {
    const csv = legacyCustomersCsv([
      {
        id: "1",
        sourceKey: "k",
        position: 1,
        name: '=HYPERLINK("x")',
        email: null,
        status: "active",
        statusOriginal: "Ativo",
        totalCents: 500,
        sourceRef: null,
        authLink: "none",
        updatedAt: "",
      },
    ]);
    expect(csv).toContain('"\'=HYPERLINK(""x"")"');
    const oc = legacyOrdersCsv([
      {
        id: "1",
        sourceKey: "k",
        orderNumber: "7",
        status: "completed",
        payment: "paid",
        method: "pix",
        totalCents: 1000,
        environment: "production",
        orderedAt: null,
        orderedAtOriginal: "",
        customerEmail: null,
        linkProof: null,
      },
    ]);
    expect(oc.split("\n")[1]).toContain('"10.00"');
    expect(oc.split("\n")[1]).toMatch(/"",""$/);
  });
});
