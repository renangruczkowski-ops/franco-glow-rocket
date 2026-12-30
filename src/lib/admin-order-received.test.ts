import { describe, expect, it } from "vitest";
import { receivedSummary } from "./admin-order-received";

const partial = {
  value: "x",
  units: [
    { value: "1133269589643175 | https://business.facebook.com/invitation/?token=new1" },
    { value: "1651696709736529\tAtvos\thttps://business.facebook.com/invitation/?token=a" },
    { value: "1452337569729974\tArauco\thttps://business.facebook.com/invitation/?token=b" },
    { value: "1623902519265424 | https://business.facebook.com/invitation/?token=new2" },
  ],
  replacement: {
    version: 1,
    recorded_at: "2026-11-18T11:18:35Z",
    replaced_units: [0, 3],
    expired: [
      { id: "228525141591670", name: "Sonangol", reason: "error" },
      { id: "168687177965508", name: "Comexport", reason: "error" },
    ],
  },
};

describe("o que o cliente recebeu (tela de pedidos do Admin)", () => {
  it("mostra as 4 BMS com ID, marcando as 2 reposições e quem elas substituem", () => {
    const r = receivedSummary(partial, 4)!;
    expect(r.units.map((u) => u.id)).toEqual([
      "1133269589643175",
      "1651696709736529",
      "1452337569729974",
      "1623902519265424",
    ]);
    expect(r.units.map((u) => u.replacement)).toEqual([true, false, false, true]);
    expect(r.units[0]!.replaces).toBe("Sonangol");
    expect(r.replacedCount).toBe(2);
    expect(r.replacedAt).toBe("2026-11-18T11:18:35.000Z");
  });
  it("nunca devolve links de convite", () => {
    expect(JSON.stringify(receivedSummary(partial, 4))).not.toContain("token=");
  });
  it("entrega incompleta não vira resumo", () => {
    expect(receivedSummary({ value: "a", units: [{ value: "a" }] }, 2)).toBeNull();
  });
});
