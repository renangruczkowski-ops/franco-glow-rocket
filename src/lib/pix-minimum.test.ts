import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const checkoutServer = readFileSync("src/lib/checkout.server.ts", "utf8");
const asaasProduction = readFileSync("src/lib/asaas-production.server.ts", "utf8");
const checkoutPage = readFileSync("src/routes/checkout.tsx", "utf8");

const MIN_MESSAGE = "O valor mínimo para pagamento por PIX é R$ 5,00.";

describe("mínimo de R$ 5,00 no PIX Asaas", () => {
  it("servidor bloqueia pedido PIX Asaas abaixo de 500 centavos antes de criar pedido/reserva", () => {
    const guard = checkoutServer.indexOf('provider === "asaas" && total < 500');
    const orderInsert = checkoutServer.search(/db\s*\.from\("orders"\)\s*\.insert/);
    expect(guard).toBeGreaterThan(-1);
    expect(orderInsert).toBeGreaterThan(guard);
    expect(checkoutServer).toContain(MIN_MESSAGE);
  });

  it("guarda do servidor vale só para PIX Asaas (Sicoob e Binance preservados)", () => {
    expect(checkoutServer).toContain('method === "pix" && provider === "asaas" && total < 500');
  });

  it("criação de cobrança Asaas recusa pedido abaixo do mínimo sem chamar o provedor", () => {
    const guard = asaasProduction.indexOf("Number(order.total_cents) < 500");
    const createPix = asaasProduction.indexOf("asaasProd.createPix");
    expect(guard).toBeGreaterThan(-1);
    expect(createPix).toBeGreaterThan(guard);
    expect(asaasProduction).toContain(MIN_MESSAGE);
  });

  it("tela desabilita o PIX abaixo do mínimo e mostra o aviso", () => {
    expect(checkoutPage).toContain("summary.pixMinCents");
    expect(checkoutPage).toContain(MIN_MESSAGE);
    expect(checkoutPage).toContain('"Mínimo R$ 5,00"');
  });

  it("valores iguais ou acima de 500 centavos não são bloqueados (comparação estrita)", () => {
    expect(checkoutServer).toContain("total < 500");
    expect(checkoutServer).not.toContain("total <= 500");
    expect(asaasProduction).toContain("Number(order.total_cents) < 500");
  });
});
