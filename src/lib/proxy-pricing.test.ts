import { describe, expect, it } from "vitest";
import {
  clampProxyQuantity,
  parseDeviceOptions,
  proxyRenewalChange,
  quoteProxy,
  PROXY_STATUSES,
  type PublicProxyPlan,
} from "./proxy-pricing";

const plan: PublicProxyPlan = {
  id: "1",
  code: "qa",
  public_name: "QA",
  short_description: "",
  description: "",
  protocols: ["HTTP", "HTTP + SOCKS5"],
  locations: ["Brasil"],
  min_quantity: 1,
  max_quantity: 50,
  cycle_days: 30,
  price_cents: 1000,
  currency: "BRL",
  default_devices: 2,
  device_options: [
    { devices: 2, price_delta_cents: 0 },
    { devices: 5, price_delta_cents: 500 },
  ],
  protocol_options: [
    { protocol: "HTTP", price_delta_cents: 0 },
    { protocol: "HTTP + SOCKS5", price_delta_cents: 200 },
  ],
  replacement_policy: "",
  featured: false,
  is_qa: true,
};

describe("quoteProxy", () => {
  it("soma adicionais por unidade e multiplica pela quantidade", () => {
    const q = quoteProxy(plan, {
      location: "Brasil",
      protocol: "HTTP + SOCKS5",
      quantity: 3,
      devices: 5,
    });
    expect(q).toMatchObject({ ok: true, unitCents: 1700, totalCents: 5100 });
  });
  it("recusa quantidade fora dos limites", () => {
    expect(
      quoteProxy(plan, { location: "Brasil", protocol: "HTTP", quantity: 51, devices: 2 }).ok,
    ).toBe(false);
    expect(
      quoteProxy(plan, { location: "Brasil", protocol: "HTTP", quantity: 0, devices: 2 }).ok,
    ).toBe(false);
  });
  it("recusa combinação indisponível", () => {
    expect(
      quoteProxy(plan, { location: "Portugal", protocol: "HTTP", quantity: 1, devices: 2 }).ok,
    ).toBe(false);
    expect(
      quoteProxy(plan, { location: "Brasil", protocol: "SOCKS4", quantity: 1, devices: 2 }).ok,
    ).toBe(false);
    expect(
      quoteProxy(plan, { location: "Brasil", protocol: "HTTP", quantity: 1, devices: 10 }).ok,
    ).toBe(false);
  });
  it("sem preço definido não gera total", () => {
    expect(
      quoteProxy(
        { ...plan, price_cents: null },
        { location: "Brasil", protocol: "HTTP", quantity: 1, devices: 2 },
      ).ok,
    ).toBe(false);
  });
  it("clamp e parse defensivos", () => {
    expect(clampProxyQuantity(plan, 999)).toBe(50);
    expect(clampProxyQuantity(plan, -3)).toBe(1);
    expect(parseDeviceOptions([{ devices: 2 }, { devices: -1 }, "x"])).toEqual([
      { devices: 2, price_delta_cents: 0 },
    ]);
  });
});

describe("renovação indisponível", () => {
  it.each(PROXY_STATUSES)("nega ativação em %s, inclusive com marcação anterior", (status) => {
    expect(proxyRenewalChange(status, false, true)).toBe("unavailable");
    expect(proxyRenewalChange(status, true, true)).toBe("unavailable");
  });
  it("cliente sem serviço ou sem assinatura não pode ativar", () => {
    expect(proxyRenewalChange(null, false, true)).toBe("unavailable");
    expect(proxyRenewalChange("awaiting_payment", false, false)).toBe("unchanged");
  });
  it("só permite revogar uma marcação antiga sem novo aceite", () => {
    expect(proxyRenewalChange("awaiting_payment", true, false)).toBe("revoke");
    expect(proxyRenewalChange("active", true, false)).toBe("revoke");
  });
});
