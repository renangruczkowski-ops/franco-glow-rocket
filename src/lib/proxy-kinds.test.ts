import { describe, expect, it } from "vitest";
import { parseKindOptions, quoteKind, type KindPlan } from "./proxy-pricing";

const base = {
  id: "1",
  code: "x",
  public_name: "X",
  short_description: "",
  description: "",
  protocols: ["HTTP"],
  locations: ["Brasil"],
  min_quantity: 1,
  max_quantity: 10,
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
const sel = { location: "Brasil", protocol: "HTTP + SOCKS5", quantity: 3, devices: 5 };

describe("quoteKind", () => {
  it("datacenter sem banda mantém cálculo anterior (R$ 17 × 3)", () => {
    const q = quoteKind(
      { ...base, product_kind: "datacenter", options: parseKindOptions({}) },
      sel,
    );
    expect(q).toMatchObject({ ok: true, unitCents: 1700, totalCents: 5100 });
  });
  it("datacenter com banda exige opção existente e soma acréscimo", () => {
    const plan: KindPlan = {
      ...base,
      product_kind: "datacenter",
      options: parseKindOptions({
        bandwidth: [
          { mbps: 100, price_delta_cents: 0 },
          { mbps: 500, price_delta_cents: 300 },
        ],
      }),
    };
    expect(quoteKind(plan, { ...sel, bandwidthMbps: 250 }).ok).toBe(false);
    expect(quoteKind(plan, { ...sel, bandwidthMbps: 500 })).toMatchObject({
      ok: true,
      unitCents: 2000,
      totalCents: 6000,
    });
  });
  it("residencial cobra pelo pacote de tráfego e valida país", () => {
    const plan: KindPlan = {
      ...base,
      price_cents: null,
      product_kind: "residential",
      options: parseKindOptions({
        traffic: [{ gb: 5, price_cents: 6000 }],
        countries: [{ id: "BR", label: "Brasil" }],
      }),
    };
    expect(quoteKind(plan, { ...sel, trafficGb: 5, countryId: "AR" }).ok).toBe(false);
    expect(quoteKind(plan, { ...sel, trafficGb: 5, countryId: "BR" })).toMatchObject({
      ok: true,
      totalCents: 6000,
      units: 1,
    });
    expect(quoteKind(plan, { ...sel, trafficGb: 7, countryId: "BR" }).ok).toBe(false);
  });
  it("residencial sem pacotes não gera preço", () => {
    const plan: KindPlan = { ...base, product_kind: "residential", options: parseKindOptions({}) };
    expect(quoteKind(plan, sel).ok).toBe(false);
  });
  it("ISP: período × quantidade, operadora filtrada por país", () => {
    const plan: KindPlan = {
      ...base,
      price_cents: null,
      product_kind: "isp",
      options: parseKindOptions({
        countries: [
          { id: "br", label: "BR" },
          { id: "us", label: "US" },
        ],
        periods: [{ id: "30", label: "30 dias", days: 30, price_cents: 3000 }],
        operators: [{ id: "a", label: "A", country_id: "br" }],
      }),
    };
    expect(
      quoteKind(plan, { ...sel, countryId: "br", periodId: "30", operatorId: "a", quantity: 2 }),
    ).toMatchObject({ ok: true, totalCents: 6000, cycleDays: 30 });
    expect(
      quoteKind(plan, { ...sel, countryId: "br", periodId: "30", operatorId: null, quantity: 2 })
        .ok,
    ).toBe(false);
    // País sem operadoras: não exige operadora
    expect(quoteKind(plan, { ...sel, countryId: "us", periodId: "30", quantity: 2 }).ok).toBe(true);
    expect(
      quoteKind(plan, { ...sel, countryId: "br", periodId: "30", operatorId: "a", quantity: 99 })
        .ok,
    ).toBe(false);
  });
  it("parser ignora opções malformadas", () => {
    const o = parseKindOptions({
      traffic: [
        { gb: "x", price_cents: 1 },
        { gb: 2, price_cents: 100 },
      ],
      periods: [{ id: "p", label: "P" }],
      rotations: [{ label: "sem id" }],
    });
    expect(o.traffic).toEqual([{ gb: 2, price_cents: 100 }]);
    expect(o.periods).toEqual([]);
    expect(o.rotations).toEqual([]);
  });
});
