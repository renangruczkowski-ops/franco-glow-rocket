import { describe, expect, it } from "vitest";
import {
  WHATSAPP_ORDER_NOTE,
  isWhatsappOrder,
  whatsappOrderUrl,
  activeTier,
  displayStock,
  isMadeToOrder,
  isOnDemand,
  quantityUnitPriceCents,
  shouldHideMtoLabel,
  tierDiscountPercent,
  tiersFor,
} from "./quantity-discounts";

describe("faixas de desconto por quantidade definidas pela dona", () => {
  it("API 250 (#213): 10+ sai R$117,90 cada", () => {
    expect(quantityUnitPriceCents(213, 10, 14700)).toBe(11790);
  });

  it("API 250 (#213): 20+ sai R$102,90 e 50+ sai R$75,90", () => {
    expect(quantityUnitPriceCents(213, 20, 14700)).toBe(10290);
    expect(quantityUnitPriceCents(213, 50, 14700)).toBe(7590);
  });

  it("Dólar Drop No Limite (#276): faixas completas 10/20/30/50/100", () => {
    expect(quantityUnitPriceCents(276, 10, 14700)).toBe(11790);
    expect(quantityUnitPriceCents(276, 20, 14700)).toBe(10290);
    expect(quantityUnitPriceCents(276, 30, 14700)).toBe(9790);
    expect(quantityUnitPriceCents(276, 50, 14700)).toBe(7590);
    expect(quantityUnitPriceCents(276, 100, 14700)).toBe(6590);
  });

  it("Drop ADS Premium (#216): mesmas faixas do Dólar Drop", () => {
    expect(quantityUnitPriceCents(216, 30, 14700)).toBe(9790);
    expect(quantityUnitPriceCents(216, 100, 14700)).toBe(6590);
  });

  it("abaixo da faixa mínima mantém o preço normal", () => {
    expect(quantityUnitPriceCents(213, 9, 14700)).toBe(14700);
    expect(quantityUnitPriceCents(1, 100, 8990)).toBe(8990);
  });

  it("maior faixa vence quando várias se aplicam", () => {
    expect(activeTier(276, 100)?.unitPriceCents).toBe(6590);
    expect(activeTier(276, 5)).toBeNull();
  });

  it("percentual de desconto da faixa", () => {
    expect(tierDiscountPercent(14700, 11790)).toBe(20);
    expect(tierDiscountPercent(14700, 14700)).toBe(0);
  });

  it("produtos sob encomenda são os combinados", () => {
    for (const id of [216, 222, 275, 276, 277]) expect(isMadeToOrder(id)).toBe(true);
    expect(isMadeToOrder(213)).toBe(false);
    expect(isMadeToOrder(999)).toBe(false);
  });

  it("Perfil Facebook (222) fica sem o rótulo 'Sob encomenda', mas continua comprável", () => {
    expect(shouldHideMtoLabel(222)).toBe(true);
    expect(shouldHideMtoLabel(275)).toBe(true);
    expect(shouldHideMtoLabel(276)).toBe(true);
    expect(isMadeToOrder(222)).toBe(true);
  });

  it("API 250 tem 3 faixas e Dólar Drop tem 5", () => {
    expect(tiersFor(213)).toHaveLength(3);
    expect(tiersFor(276)).toHaveLength(5);
    expect(tiersFor(1)).toHaveLength(0);
  });

  it.each([216, 222, 275, 276, 277])("produto %i tem 20 unidades próprias informadas", (id) => {
    expect(displayStock(id, 0)).toBe(20);
    expect(displayStock(id, 7)).toBe(20);
  });

  it("não atribui as 20 unidades a outros produtos", () => {
    expect(displayStock(213, 12)).toBe(12);
  });

  it("automação (#280) e mentoria (#281) compram sem estoque e sem contagem de unidades", () => {
    for (const id of [280, 281]) {
      expect(isMadeToOrder(id)).toBe(true);
      expect(shouldHideMtoLabel(id)).toBe(true);
      expect(isOnDemand(id)).toBe(true);
      expect(displayStock(id, 0)).toBe(0);
      expect(displayStock(id, 7)).toBe(0);
    }
  });
});

describe("pacote 100 BMS 250 Disparo (#284)", () => {
  it("pode ser comprado sem estoque, com entrega combinada no atendimento", async () => {
    const m = await import("./quantity-discounts");
    expect(m.isMadeToOrder(284)).toBe(true);
    expect(m.isOnDemand(284)).toBe(true);
  });
  it("não mostra quantidade inventada na vitrine", async () => {
    const m = await import("./quantity-discounts");
    expect(m.displayStock(284, 0)).toBe(0);
  });
});

describe("Disparo Ilimitado #286 (pedido só pelo WhatsApp)", () => {
  it("não é vendido pelo site nem sob encomenda", () => {
    expect(isWhatsappOrder(286)).toBe(true);
    expect(isMadeToOrder(286)).toBe(false);
  });
  it("mostra R$ 0,25 por mensagem com mínimo de 20 mil", () => {
    expect(WHATSAPP_ORDER_NOTE[286]).toBe("por mensagem entregue · mínimo 20 mil");
  });
  it("abre o WhatsApp com o nome do produto", () => {
    expect(
      whatsappOrderUrl(
        "https://wa.me/5547999087742",
        "🚀 DISPARO ILIMITADO • R$ 0,25 POR MENSAGEM 🚀",
      ),
    ).toBe(
      "https://wa.me/5547999087742?text=" +
        encodeURIComponent("Olá! Quero fazer um pedido de DISPARO ILIMITADO R$ 0,25 POR MENSAGEM."),
    );
  });
});
