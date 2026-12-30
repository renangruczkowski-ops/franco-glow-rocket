import { describe, expect, it } from "vitest";
import {
  groupLinkAlerts,
  linkAgeDays,
  linkAgeLevel,
  linkExpiryDay,
  parseSheetDate,
  shouldSendDailyAlert,
  soldSheetText,
} from "./invite-link-age";

describe("validade dos links de convite", () => {
  it("avisa a partir do dia 25 e marca vencido no dia 30", () => {
    expect(linkAgeLevel(24)).toBe("ok");
    expect(linkAgeLevel(25)).toBe("warn");
    expect(linkAgeLevel(29)).toBe("warn");
    expect(linkAgeLevel(30)).toBe("expired");
  });

  it("link gerado em 23/11 vence em 23/12 e entra no aviso em 18/12", () => {
    expect(linkExpiryDay("2026-11-23")).toBe("2026-12-23");
    expect(linkAgeDays("2026-11-23", "2026-12-17")).toBe(24);
    expect(linkAgeDays("2026-11-23", "2026-12-18")).toBe(25);
  });

  it("lê a data da planilha da dona", () => {
    expect(parseSheetDate("23/11", "2026-11-23")).toBe("2026-11-23");
    expect(parseSheetDate("28/12", "2027-01-05")).toBe("2026-12-28");
    expect(parseSheetDate("23/11/2026", "2026-12-01")).toBe("2026-11-23");
    expect(parseSheetDate(46349, "2026-11-23")).toBe("2026-11-23");
    expect(parseSheetDate("31/02", "2026-11-23")).toBeNull();
    expect(parseSheetDate("ontem", "2026-11-23")).toBeNull();
  });

  it("agrupa só as BMS que já precisam de aviso", () => {
    const g = groupLinkAlerts(
      [
        { productId: 216, productName: "Drop Ads", generatedOn: "2026-11-23" },
        { productId: 216, productName: "Drop Ads", generatedOn: "2026-11-23" },
        { productId: 216, productName: "Drop Ads", generatedOn: "2026-11-01" },
        { productId: 216, productName: "Drop Ads", generatedOn: "2026-12-10" },
      ],
      "2026-12-18",
    );
    expect(g.map((x) => [x.level, x.count])).toEqual([
      ["expired", 1],
      ["warn", 2],
    ]);
  });

  it("manda o aviso uma vez por dia, a partir das 9h de São Paulo", () => {
    expect(shouldSendDailyAlert(null, Date.parse("2026-12-18T11:30:00Z"))).toBe(false);
    expect(shouldSendDailyAlert(null, Date.parse("2026-12-18T12:00:00Z"))).toBe(true);
    expect(shouldSendDailyAlert("2026-12-18", Date.parse("2026-12-18T20:00:00Z"))).toBe(false);
  });

  it("escreve Vendido com pedido e horário de Brasília", () => {
    expect(soldSheetText(163, "2026-11-24T13:30:00Z")).toBe(
      "🔴 Vendido · pedido #163 · 24/11 às 10:30",
    );
  });
});
