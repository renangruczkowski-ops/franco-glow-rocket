import { describe, expect, it } from "vitest";
import { resolveOrderablePlan, type SupplierCatalogRow } from "@/lib/proxy-order-guard";
import {
  parseKindOptions,
  quoteKind,
  type KindPlan,
  type KindSelection,
  type ProductKind,
} from "@/lib/proxy-pricing";

// Fixtures no formato de resposta GET /plans/{slug} (sem dados reais: token ausente).
const NOW = Date.parse("2026-09-27T12:00:00Z");
const fresh = new Date(NOW - 60_000).toISOString();

function plan(kind: ProductKind, options: unknown, extra: Partial<KindPlan> = {}): KindPlan {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    code: `qa-${kind}`,
    public_name: kind,
    short_description: "",
    description: "",
    protocols: ["HTTP", "SOCKS5"],
    locations: ["BR", "US"],
    min_quantity: 1,
    max_quantity: 10,
    cycle_days: 30,
    price_cents: 1000,
    currency: "BRL",
    default_devices: 1,
    device_options: [{ devices: 2, price_delta_cents: 500 }],
    protocol_options: [{ protocol: "SOCKS5", price_delta_cents: 200 }],
    replacement_policy: "",
    featured: false,
    is_qa: true,
    product_kind: kind,
    options: parseKindOptions(options),
    ...extra,
  };
}
function row(
  kind: string,
  detail: unknown,
  extra: Partial<SupplierCatalogRow> = {},
): SupplierCatalogRow {
  return {
    slug: "sup-1",
    kind,
    available: true,
    removed_at: null,
    supplier_options: detail,
    detail_fetched_at: fresh,
    content_hash: "h1",
    ...extra,
  };
}
const sel = (s: Partial<KindSelection>): KindSelection => ({
  location: "BR",
  protocol: "HTTP",
  quantity: 1,
  devices: 1,
  ...s,
});
function order(
  p: KindPlan,
  r: SupplierCatalogRow | null,
  s: KindSelection,
  slug: string | null = "sup-1",
) {
  const res = resolveOrderablePlan(p, slug, r, NOW);
  if (!res.ok) return { ok: false as const, reason: res.reason };
  return quoteKind(res.plan, s);
}

describe("pedido QA sem fornecedor (sem regressão)", () => {
  it("mantém opções Franco quando o plano não tem slug", () => {
    const p = plan("datacenter", {});
    const q = order(p, null, sel({ protocol: "SOCKS5", devices: 2, quantity: 3 }), null);
    expect(q.ok && q.totalCents).toBe((1000 + 200 + 500) * 3);
  });
});

describe("estado do catálogo do fornecedor", () => {
  const p = plan("datacenter", {});
  it.each([
    ["sem linha", null, "indisponível"],
    ["removido", row("datacenter", {}, { removed_at: fresh }), "saiu do catálogo"],
    ["indisponível", row("datacenter", {}, { available: false }), "indisponível no fornecedor"],
    ["tipo desconhecido", row("unknown", {}), "não identificado"],
    ["tipo diferente", row("residential", {}), "não confere"],
    ["sem detalhe", row("datacenter", {}, { detail_fetched_at: null }), "ainda não foram lidos"],
    [
      "detalhe velho",
      row("datacenter", {}, { detail_fetched_at: new Date(NOW - 25 * 3600_000).toISOString() }),
      "desatualizado",
    ],
    ["slug trocado", row("datacenter", {}, { slug: "outro" }), "indisponível"],
  ])("%s é rejeitado", (_n, r, msg) => {
    const q = order(p, r, sel({}));
    expect(q.ok).toBe(false);
    expect(!q.ok && q.reason).toContain(msg);
  });
});

describe("Datacenter", () => {
  const p = plan("datacenter", {
    bandwidth: [
      { mbps: 100, price_delta_cents: 0 },
      { mbps: 500, price_delta_cents: 300 },
    ],
  });
  const r = row("datacenter", { protocols: ["HTTP"] });
  it("aceita combinação válida e soma banda", () => {
    const q = order(p, r, sel({ bandwidthMbps: 500, quantity: 2 }));
    expect(q.ok && q.totalCents).toBe(1300 * 2);
  });
  it("rejeita protocolo que o fornecedor não oferece", () => {
    expect(order(p, r, sel({ protocol: "SOCKS5", bandwidthMbps: 100 })).ok).toBe(false);
  });
  it("rejeita localização, dispositivos, banda e quantidade forjados", () => {
    expect(order(p, r, sel({ location: "XX", bandwidthMbps: 100 })).ok).toBe(false);
    expect(order(p, r, sel({ devices: 7, bandwidthMbps: 100 })).ok).toBe(false);
    expect(order(p, r, sel({ bandwidthMbps: 999 })).ok).toBe(false);
    expect(order(p, r, sel({ bandwidthMbps: 100, quantity: 11 })).ok).toBe(false);
  });
  it("rejeita plano sem preço Franco", () => {
    expect(
      order(plan("datacenter", {}, { price_cents: null }), row("datacenter", {}), sel({})).ok,
    ).toBe(false);
  });
});

describe("Residencial", () => {
  const p = plan("residential", {
    traffic: [
      { gb: 5, price_cents: 6000 },
      { gb: 10, price_cents: 11000 },
    ],
    countries: [
      { id: "BR", label: "Brasil" },
      { id: "AR", label: "Argentina" },
    ],
  });
  const r = row("residential", { traffic_gb: [10, 20], countries: [{ id: "BR", name: "Brasil" }] });
  it("aceita pacote e país oferecidos pelos dois lados", () => {
    const q = order(p, r, sel({ trafficGb: 10, countryId: "BR" }));
    expect(q.ok && q.totalCents).toBe(11000);
  });
  it("rejeita pacote removido do fornecedor, sem preço Franco e país fora da lista", () => {
    expect(order(p, r, sel({ trafficGb: 5, countryId: "BR" })).ok).toBe(false);
    expect(order(p, r, sel({ trafficGb: 20, countryId: "BR" })).ok).toBe(false);
    expect(order(p, r, sel({ trafficGb: 10, countryId: "AR" })).ok).toBe(false);
  });
});

const ispOptions = {
  countries: [
    { id: "1", label: "Brasil" },
    { id: "2", label: "EUA" },
  ],
  periods: [
    { id: "p30", label: "30 dias", days: 30, price_cents: 8000 },
    { id: "p90", label: "90 dias", days: 90, price_cents: 20000 },
  ],
  operators: [
    { id: "op1", label: "Op A" },
    { id: "op2", label: "Op B" },
  ],
  rotations: [
    { id: "r5", label: "5 min" },
    { id: "r10", label: "10 min" },
  ],
  target_sections: [{ id: "t1", label: "Seção 1" }],
};
const ispDetail = {
  countries: [
    { id: 1, name: "Brasil" },
    { id: 2, name: "EUA" },
  ],
  periods: [{ id: "p30", days: 30 }],
  operators: [
    { id: "op1", country_id: 1 },
    { id: "op2", country_id: 2 },
  ],
  rotations: [{ id: "r5" }],
};

describe.each(["isp", "mobile"] as const)("%s", (kind) => {
  const p = plan(kind, ispOptions);
  const r = row(kind, ispDetail);
  const ok = sel({
    countryId: "1",
    periodId: "p30",
    operatorId: "op1",
    rotationId: "r5",
    targetSectionId: "t1",
    quantity: 2,
  });
  it("aceita país/período/operadora/rotação/seção válidos", () => {
    const q = order(p, r, ok);
    expect(q.ok).toBe(true);
    expect(q.ok && q.totalCents).toBe(16000);
  });
  it("rejeita período removido, operadora de outro país, rotação removida e seção inexistente", () => {
    expect(order(p, r, { ...ok, periodId: "p90" }).ok).toBe(false);
    expect(order(p, r, { ...ok, operatorId: "op2" }).ok).toBe(false);
    expect(order(p, r, { ...ok, rotationId: "r10" }).ok).toBe(false);
    expect(order(p, r, { ...ok, targetSectionId: "zz" }).ok).toBe(false);
    expect(order(p, r, { ...ok, quantity: 50 }).ok).toBe(false);
  });
  it("preço vem do servidor: total forjado não confere", () => {
    const q = order(p, r, ok);
    expect(q.ok && q.totalCents === 1).toBe(false);
  });
});

import { applicablePayload, inapplicableFieldError } from "@/lib/proxy-order-guard";

describe("campos não aplicáveis por família (payload forjado)", () => {
  const base = { location: "", protocol: "", quantity: 1, devices: 1 };
  it.each([
    [
      "datacenter",
      { ...base, location: "BR", protocol: "HTTP", trafficGb: 10 },
      "pacote de tráfego",
    ],
    [
      "datacenter",
      { ...base, location: "BR", protocol: "HTTP", countryId: "1", periodId: "p30" },
      "país, período",
    ],
    ["residential", { ...base, trafficGb: 10, bandwidthMbps: 500 }, "limite de banda"],
    ["residential", { ...base, trafficGb: 10, quantity: 5 }, "quantidade"],
    [
      "residential",
      { ...base, trafficGb: 10, location: "BR", protocol: "SOCKS5" },
      "localização, protocolo",
    ],
    ["isp", { ...base, countryId: "1", trafficGb: 10 }, "pacote de tráfego"],
    ["mobile", { ...base, countryId: "1", devices: 3 }, "dispositivos"],
    ["mobile", { ...base, countryId: "1", bandwidthMbps: 100 }, "limite de banda"],
  ])("%s recusa %j", (kind, sel, msg) => {
    expect(inapplicableFieldError(kind, sel)).toContain(msg);
  });
  it("aceita valores neutros (null, '' e 1) do wizard legado", () => {
    expect(
      inapplicableFieldError("residential", {
        ...base,
        trafficGb: 10,
        bandwidthMbps: null,
        periodId: "",
        operatorId: null,
      }),
    ).toBeNull();
    expect(
      inapplicableFieldError("datacenter", {
        location: "BR",
        protocol: "HTTP",
        quantity: 3,
        devices: 2,
        bandwidthMbps: 100,
        trafficGb: null,
        countryId: null,
      }),
    ).toBeNull();
  });
  it("tipo inválido é recusado", () => {
    expect(inapplicableFieldError("satelite", base)).toBeTruthy();
  });
  it.each(["datacenter", "residential", "isp", "mobile"])(
    "payload normalizado de %s passa na checagem",
    (kind) => {
      const dirty = {
        location: "BR",
        protocol: "HTTP",
        quantity: 4,
        devices: 2,
        bandwidthMbps: 500,
        trafficGb: 10,
        countryId: "1",
        periodId: "p30",
        operatorId: "op1",
        rotationId: "r5",
        targetSectionId: "t1",
      };
      expect(inapplicableFieldError(kind, applicablePayload(kind, dirty))).toBeNull();
    },
  );
});

describe("vitrine e pedido usam a mesma regra de catálogo", () => {
  it("plano ligado sem linha no catálogo não é contratável", () => {
    const r = resolveOrderablePlan(plan("isp", ispOptions), "sup-1", null, NOW);
    expect(r.ok).toBe(false);
  });
  it("catálogo fresco libera e restringe opções às do fornecedor", () => {
    const r = resolveOrderablePlan(plan("isp", ispOptions), "sup-1", row("isp", ispDetail), NOW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.plan.options.periods.map((p) => p.id)).toEqual(["p30"]);
      expect(r.plan.options.rotations.map((p) => p.id)).toEqual(["r5"]);
      expect(r.plan.options.operators.find((o) => o.id === "op2")?.country_id).toBe("2");
    }
  });
  it("catálogo no limite de 24 h ainda vale; logo depois não", () => {
    const at = (ms: number) =>
      resolveOrderablePlan(
        plan("datacenter", {}),
        "sup-1",
        row("datacenter", {}, { detail_fetched_at: new Date(NOW - ms).toISOString() }),
        NOW,
      ).ok;
    expect(at(24 * 3600_000)).toBe(true);
    expect(at(24 * 3600_000 + 1000)).toBe(false);
  });
});
