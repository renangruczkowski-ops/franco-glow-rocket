import { describe, expect, it, vi } from "vitest";
import { createProxyBrClient, ProxyBrError, PROXYBR_BASE_URL } from "./proxybr.server";
import { diffCatalog, marginCents, parsePlans, toCostCents } from "./proxybr-catalog";

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe("cliente ProxyBR (leitura)", () => {
  it("sem credencial não chama a rede", async () => {
    const f = vi.fn();
    await expect(
      createProxyBrClient({ token: undefined, fetchImpl: f }).plans(),
    ).rejects.toMatchObject({ code: "not_configured" });
    expect(f).not.toHaveBeenCalled();
  });
  it("envia Bearer e Accept JSON em GET", async () => {
    const f = vi.fn().mockResolvedValue(ok({ data: [] }));
    await createProxyBrClient({ token: "t", fetchImpl: f }).plans();
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(`${PROXYBR_BASE_URL}/plans`);
    expect(init.method).toBe("GET");
    expect(init.headers).toMatchObject({ Authorization: "Bearer t", Accept: "application/json" });
  });
  it("429 respeita Retry-After", async () => {
    const f = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 429, headers: { "Retry-After": "17" } }));
    const err = (await createProxyBrClient({ token: "t", fetchImpl: f })
      .plans()
      .catch((e: unknown) => e)) as ProxyBrError;
    expect(err).toBeInstanceOf(ProxyBrError);
    expect(err.retryAfter).toBe(17);
  });
  it("limite local bloqueia antes da rede", async () => {
    const f = vi.fn();
    await expect(
      createProxyBrClient({ token: "t", fetchImpl: f, takeSlot: async () => 30 }).plans(),
    ).rejects.toMatchObject({ code: "rate_limited", retryAfter: 30 });
    expect(f).not.toHaveBeenCalled();
  });
  it("401 vira credencial recusada sem expor token", async () => {
    const f = vi.fn().mockResolvedValue(new Response("", { status: 401 }));
    const err = (await createProxyBrClient({ token: "segredo", fetchImpl: f })
      .me()
      .catch((e: unknown) => e)) as ProxyBrError;
    expect(err.code).toBe("unauthorized");
    expect(err.message).not.toContain("segredo");
  });
  it("timeout é tratado", async () => {
    const f = vi.fn(
      (_u: string, init: RequestInit) =>
        new Promise((_, rej) =>
          init.signal!.addEventListener("abort", () =>
            rej(Object.assign(new Error("x"), { name: "AbortError" })),
          ),
        ),
    );
    await expect(
      createProxyBrClient({ token: "t", fetchImpl: f as never, timeoutMs: 5 }).plans(),
    ).rejects.toMatchObject({ code: "timeout" });
  });
  it("não expõe métodos de compra/renovação/cancelamento", () => {
    const c = createProxyBrClient({ token: "t" }) as Record<string, unknown>;
    for (const k of ["order", "createOrder", "renew", "cancel", "revoke", "rotate", "recharge"])
      expect(c[k]).toBeUndefined();
  });
});

describe("parser do catálogo", () => {
  it("lê lista em data, detecta tipo e custo", () => {
    const p = parsePlans({
      data: [
        { slug: "dc-br", name: "DC BR", type: "datacenter", price: "12,50" },
        { slug: "res", type: "residential", price_cents: 900 },
        { slug: "dc-br" },
        { name: "sem slug" },
      ],
    });
    expect(p.map((x) => x.slug)).toEqual(["dc-br", "res"]);
    expect(p[0]).toMatchObject({ kind: "datacenter", cost_cents: 1250 });
    expect(p[1]).toMatchObject({ kind: "residential", cost_cents: 900 });
  });
  it("custo ausente é null, não zero", () => expect(toCostCents({})).toBeNull());
  it("diff identifica novos, removidos e custo alterado", () => {
    const next = parsePlans([
      { slug: "a", price: 10 },
      { slug: "c", price: 1 },
    ]);
    const d = diffCatalog(
      [
        { slug: "a", cost_cents: 900, content_hash: "x" },
        { slug: "b", cost_cents: 1, content_hash: "y" },
      ],
      next,
    );
    expect(d.added).toEqual(["c"]);
    expect(d.removed).toEqual(["b"]);
    expect(d.costChanged).toEqual([{ slug: "a", before: 900, after: 1000 }]);
  });
  it("margem negativa detectada", () => {
    expect(marginCents(800, 1000)).toBe(-200);
    expect(marginCents(null, 1000)).toBeNull();
  });
});

import { extractSupplierOptions, mappingPending, restrictToSupplier } from "./proxybr-catalog";
import { parseKindOptions } from "./proxy-pricing";

describe("detalhes do fornecedor", () => {
  it("extrai só campos informados", () => {
    const o = extractSupplierOptions({
      data: {
        countries: [{ code: "BR", name: "Brasil" }],
        periods: [{ id: "30d", name: "30 dias", days: 30 }],
        rotations: ["sticky"],
        traffic_gb: [1, 5, 5],
        protocols: ["http", "socks5"],
      },
    });
    expect(o.countries).toEqual([{ id: "BR", label: "Brasil" }]);
    expect(o.periods[0]).toMatchObject({ id: "30d", days: 30 });
    expect(o.traffic_gb).toEqual([1, 5]);
    expect(o.protocols).toEqual(["HTTP", "SOCKS5"]);
    expect(extractSupplierOptions({ name: "x" }).countries).toEqual([]);
  });
  it("geografia em lista vira países", () => {
    expect(extractSupplierOptions({ data: [{ iso: "US", name: "EUA" }] }).countries[0]!.id).toBe(
      "US",
    );
  });
  it("restringe opções Franco às do fornecedor", () => {
    const franco = parseKindOptions({
      countries: [{ id: "BR" }, { id: "AR" }],
      periods: [{ id: "30d", days: 30, price_cents: 100 }],
      traffic: [
        { gb: 1, price_cents: 1 },
        { gb: 99, price_cents: 9 },
      ],
    });
    const r = restrictToSupplier(
      franco,
      extractSupplierOptions({ countries: ["BR"], traffic_gb: [1] }),
    );
    expect(r.countries.map((c) => c.id)).toEqual(["BR"]);
    expect(r.traffic.map((t) => t.gb)).toEqual([1]);
    expect(r.periods).toHaveLength(1); // fornecedor não informou períodos: sem restrição
  });
  it("lista pendências sem ativar", () => {
    expect(
      mappingPending({
        kind: "datacenter",
        linkedPlan: null,
        supplier: null,
        detailFetched: false,
      }).map((p) => p.code),
    ).toEqual(["detail", "link"]);
    const p = mappingPending({
      kind: "residential",
      detailFetched: true,
      supplier: extractSupplierOptions({ traffic_gb: [1, 5] }),
      linkedPlan: {
        price_cents: null,
        active: false,
        is_qa: false,
        options: parseKindOptions({ traffic: [{ gb: 1, price_cents: 10 }] }),
      },
    });
    expect(p.map((x) => x.code)).toEqual(["price:pacotes GB", "inactive"]);
  });
  it("429 grava pausa compartilhada", async () => {
    const onRateLimited = vi.fn();
    const f = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 429, headers: { "Retry-After": "20" } }));
    await createProxyBrClient({ token: "t", fetchImpl: f, onRateLimited })
      .plan("abc")
      .catch(() => {});
    expect(onRateLimited).toHaveBeenCalledWith(20);
  });
});

import { orderInputFromConfig, buildOrderBody as buildBody2 } from "@/lib/proxybr-orders";
describe("orderInputFromConfig", () => {
  it("datacenter envia location_code e protocolo do fornecedor", () => {
    const i = orderInputFromConfig(
      "datacenter",
      "etsttt",
      {
        location: "Estados Unidos",
        location_code: "us",
        protocol: "SOCKS5",
        quantity: 2,
        devices: 2,
      },
      "ecom",
    );
    expect(buildBody2(i)).toEqual({
      plan_slug: "etsttt",
      quantity: 2,
      use_case: "ecom",
      protocol: "socks5",
      location_code: "us",
    });
  });
  it("ISP envia country_id numérico e period_id", () => {
    const i = orderInputFromConfig("isp", "proxy-isp", {
      country: "Brasil",
      country_id: "3282428",
      period: "30 dias",
      period_id: "30d",
      quantity: 1,
    });
    expect(buildBody2(i)).toEqual({
      plan_slug: "proxy-isp",
      quantity: 1,
      country_id: 3282428,
      period_id: "30d",
    });
  });
  it("residencial envia só traffic_gb", () => {
    expect(buildBody2(orderInputFromConfig("residential", "xx", { traffic_gb: 5 }))).toEqual({
      plan_slug: "xx",
      traffic_gb: 5,
    });
  });
  it("recusa localização sem código", () => {
    expect(() =>
      orderInputFromConfig("datacenter", "etsttt", { location: "Brasil", quantity: 1 }),
    ).toThrow();
  });
});
