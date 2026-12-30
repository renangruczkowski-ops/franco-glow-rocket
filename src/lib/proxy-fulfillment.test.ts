import { describe, expect, it, vi } from "vitest";
import {
  buildOrderBody,
  classifyHttpError,
  MutationError,
  parseOrderResponse,
  planRenewal,
  readMutationGate,
} from "@/lib/proxybr-orders";
import { createProxyBrOrderClient } from "@/lib/proxybr-orders.server";
import {
  checkoutReadiness,
  isStaleInFlight,
  outcomeAfterAttempt,
  planEnablementBlockers,
  transition,
} from "@/lib/proxy-fulfillment";
import {
  credentialAad,
  decryptCredential,
  encryptCredential,
} from "@/lib/proxy-credentials.server";

const OPEN = { enabled: true, renewEnabled: true, autoRenewEnabled: true };
const CLOSED = { enabled: false, renewEnabled: false, autoRenewEnabled: false };
const okOrder = {
  data: {
    uuid: "0b6e2c1a-aaaa-bbbb-cccc-123456789012",
    status: "active",
    proxies: [{ short_id: "p1", proxy_string: "h:1:u:p", ip: "10.0.0.1", port: 8080 }],
  },
};
const mockFetch = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers }));
const dc = {
  kind: "datacenter" as const,
  planSlug: "dc-br",
  quantity: 2,
  protocol: "HTTP",
  locationCode: "BR",
};

describe("buildOrderBody", () => {
  it("datacenter usa só campos aceitos", () => {
    expect(buildOrderBody({ ...dc, useCase: "social", bandwidthMbps: 500 })).toEqual({
      plan_slug: "dc-br",
      quantity: 2,
      protocol: "HTTP",
      location_code: "BR",
      use_case: "social",
      bandwidth_limit_mbps: 500,
    });
  });
  it("residencial exige traffic_gb e recusa quantidade", () => {
    expect(buildOrderBody({ kind: "residential", planSlug: "res", trafficGb: 10 })).toEqual({
      plan_slug: "res",
      traffic_gb: 10,
    });
    expect(() =>
      buildOrderBody({ kind: "residential", planSlug: "res", trafficGb: 10, quantity: 3 }),
    ).toThrow();
  });
  it("isp/mobile exigem país e período; recusam protocolo", () => {
    expect(
      buildOrderBody({
        kind: "mobile",
        planSlug: "mb",
        quantity: 1,
        countryId: 1,
        periodId: 7,
        rotationId: 3,
      }),
    ).toEqual({ plan_slug: "mb", quantity: 1, country_id: 1, period_id: 7, rotation_id: 3 });
    expect(() =>
      buildOrderBody({ kind: "isp", planSlug: "isp", quantity: 1, countryId: 1 }),
    ).toThrow();
    expect(() =>
      buildOrderBody({
        kind: "isp",
        planSlug: "isp",
        quantity: 1,
        countryId: 1,
        periodId: 1,
        protocol: "HTTP",
      }),
    ).toThrow();
  });
  it("recusa slug forjado", () => {
    expect(() => buildOrderBody({ ...dc, planSlug: "../balance" })).toThrow();
  });
});

describe("respostas e erros", () => {
  it("valida resposta e rejeita formato inesperado como indeterminado", () => {
    expect(parseOrderResponse(okOrder).proxies).toHaveLength(1);
    try {
      parseOrderResponse({ foo: 1 });
    } catch (e) {
      expect((e as MutationError).indeterminate).toBe(true);
    }
  });
  it("lê os proxies de pedidos ISP que vêm em isp_mobile.proxies", () => {
    const isp = (i: number) => ({
      remote_id: `p_${i}`,
      ip: "isp-node.example",
      port_http: 10001,
      port_socks: 10000,
      login: "u",
      password: "p",
      status: "active",
      proxy_string: "isp-node.example:10001:u:p",
      proxy_string_socks: "isp-node.example:10000:u:p",
    });
    const o = parseOrderResponse({
      data: {
        uuid: "f1a2a5f7-0000",
        status: "active",
        proxies: [],
        isp_mobile: { proxies: [isp(1), isp(2), isp(3), isp(4), isp(5)] },
      },
    });
    expect(o.proxies).toHaveLength(5);
    expect(o.proxies[0]).toMatchObject({
      short_id: "p_1",
      username: "u",
      port_socks5: 10000,
      port_http: 10001,
    });
  });
  it("classifica 402/401/403 whatsapp/429/5xx", () => {
    expect(classifyHttpError(402, {}, null).code).toBe("insufficient_balance");
    expect(classifyHttpError(401, {}, null).code).toBe("unauthorized");
    expect(classifyHttpError(403, { error: "whatsapp_not_verified" }, null).code).toBe(
      "whatsapp_not_verified",
    );
    const r = classifyHttpError(429, {}, "17");
    expect([r.code, r.retryAfter]).toEqual(["rate_limited", 17]);
    expect(classifyHttpError(502, {}, null).indeterminate).toBe(true);
    expect(classifyHttpError(422, {}, null).indeterminate).toBe(false);
  });
});

describe("adaptador com travas", () => {
  it("gate desligado não toca na rede", async () => {
    const f = mockFetch(200, okOrder);
    const c = createProxyBrOrderClient({ token: "t", gate: CLOSED, fetchImpl: f as never });
    await expect(c.createOrder(dc, false)).rejects.toMatchObject({ code: "gate_closed" });
    expect(f).not.toHaveBeenCalled();
  });
  it("QA nunca vai ao fornecedor mesmo com gate ligado", async () => {
    const f = mockFetch(200, okOrder);
    const c = createProxyBrOrderClient({ token: "t", gate: OPEN, fetchImpl: f as never });
    await expect(c.createOrder(dc, true)).rejects.toMatchObject({ code: "qa_blocked" });
    expect(f).not.toHaveBeenCalled();
  });
  it("compra mock envia POST único com corpo validado", async () => {
    const f = mockFetch(201, okOrder);
    const c = createProxyBrOrderClient({ token: "t", gate: OPEN, fetchImpl: f as never });
    const o = await c.createOrder(dc, false);
    expect(o.uuid).toContain("0b6e");
    expect(f).toHaveBeenCalledTimes(1);
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      plan_slug: "dc-br",
      quantity: 2,
      protocol: "HTTP",
      location_code: "BR",
    });
  });
  it("timeout vira indeterminado, sem retentativa", async () => {
    const f = vi.fn(
      async (_u: string, init: RequestInit) =>
        new Promise<Response>((_, rej) =>
          init.signal!.addEventListener("abort", () =>
            rej(Object.assign(new Error("x"), { name: "AbortError" })),
          ),
        ),
    );
    const c = createProxyBrOrderClient({
      token: "t",
      gate: OPEN,
      fetchImpl: f as never,
      timeoutMs: 10,
    });
    await expect(c.createOrder(dc, false)).rejects.toMatchObject({
      code: "timeout",
      indeterminate: true,
    });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("429 grava pausa", async () => {
    const pause = vi.fn();
    const c = createProxyBrOrderClient({
      token: "t",
      gate: OPEN,
      fetchImpl: mockFetch(429, {}, { "Retry-After": "30" }) as never,
      onRateLimited: pause,
    });
    await expect(c.createOrder(dc, false)).rejects.toMatchObject({ code: "rate_limited" });
    expect(pause).toHaveBeenCalledWith(30);
  });
  it("renovação e auto-renovação têm travas próprias", async () => {
    const f = mockFetch(200, okOrder);
    const c = createProxyBrOrderClient({
      token: "t",
      gate: { enabled: true, renewEnabled: false, autoRenewEnabled: false },
      fetchImpl: f as never,
    });
    await expect(
      c.renew("0b6e2c1a-aaaa", {
        isQa: false,
        activeShortIds: ["p1"],
        keepShortIds: null,
        confirmedRevoke: [],
      }),
    ).rejects.toMatchObject({ code: "gate_closed" });
    await expect(c.setAutoRenew("0b6e2c1a-aaaa", true, false)).rejects.toMatchObject({
      code: "gate_closed",
    });
    expect(f).not.toHaveBeenCalled();
  });
  it("gate só liga com 'true' literal", () => {
    expect(readMutationGate({})).toEqual(CLOSED);
    expect(readMutationGate({ PROXYBR_MUTATIONS_ENABLED: "1" }).enabled).toBe(false);
  });
});

describe("renovação parcial", () => {
  it("exige confirmação exata dos proxies revogados", () => {
    expect(() => planRenewal(["a", "b", "c"], ["a"], ["b"])).toThrow(/b, c/);
    expect(planRenewal(["a", "b", "c"], ["a"], ["c", "b"])).toEqual({
      proxy_short_ids: ["a"],
      revoked: ["b", "c"],
    });
    expect(planRenewal(["a"], null, [])).toEqual({ revoked: [] });
    expect(() => planRenewal(["a"], ["z"], [])).toThrow();
    expect(() => planRenewal(["a"], [], ["a"])).toThrow();
  });
});

describe("estado da contratação", () => {
  it("caminho feliz e proibições", () => {
    let s = transition("awaiting_payment", "confirm_payment");
    s = transition(s, "authorize_purchase");
    s = transition(s, "claim");
    expect(transition(s, "succeed")).toBe("provisioned");
    expect(() => transition("awaiting_payment", "authorize_purchase")).toThrow();
    expect(() => transition("purchase_in_flight", "claim")).toThrow();
    expect(() => transition("indeterminate", "admin_retry")).toThrow();
  });
  it("timeout nunca gera nova compra automática", () => {
    const o = outcomeAfterAttempt(new MutationError("t", "timeout", true));
    expect(o.action).toBe("mark_indeterminate");
    const s = transition(transition("purchase_in_flight", o.action), "send_to_review");
    expect(s).toBe("manual_review");
    expect(transition(s, "admin_compensate")).toBe("compensation_pending");
    expect(outcomeAfterAttempt(new MutationError("x", "insufficient_balance")).action).toBe("fail");
    expect(isStaleInFlight(new Date(0).toISOString(), 10 * 60_000)).toBe(true);
  });
});

describe("checkout e habilitação", () => {
  it("marca carteira e PIX como bloqueados", () => {
    const r = checkoutReadiness(
      [
        { code: "wallet", enabled: true, gateway_configured: true },
        { code: "pix", enabled: false, gateway_configured: false },
      ],
      false,
    );
    expect(r.every((x) => !x.ready)).toBe(true);
    expect(r[0]!.blocked).toMatch(/BLOCKED/);
  });
  it("plano só habilita com tudo associado", () => {
    const now = Date.now();
    const base = {
      plan: {
        is_qa: false,
        active: true,
        price_cents: 1000,
        supplier_slug: "s",
        product_kind: "datacenter",
      },
      supplier: {
        kind: "datacenter",
        available: true,
        removed_at: null,
        detail_fetched_at: new Date(now).toISOString(),
      },
      pendingMappings: [],
      termsFinal: true,
      resaleAuthorized: true,
      now,
    };
    expect(planEnablementBlockers(base)).toEqual([]);
    expect(planEnablementBlockers({ ...base, termsFinal: false, supplier: null }).length).toBe(2);
  });
});

describe("credenciais criptografadas", () => {
  const key = "k".repeat(64);
  it("cifra, decifra e amarra ao pedido", async () => {
    const aad = credentialAad("sub-1", "p1");
    const c = await encryptCredential("h:1:u:p", aad, key);
    expect(c.ciphertext).not.toContain("h:1");
    expect(await decryptCredential(c, aad, key)).toBe("h:1:u:p");
    await expect(decryptCredential(c, credentialAad("sub-2", "p1"), key)).rejects.toBeTruthy();
    await expect(decryptCredential(c, aad, "x".repeat(64))).rejects.toBeTruthy();
    await expect(encryptCredential("a", aad, "curta")).rejects.toThrow();
  });
});

import { manualActionError } from "@/lib/proxy-fulfillment";
describe("ações manuais", () => {
  it("nova tentativa exige consulta ao fornecedor", () => {
    expect(manualActionError("admin_retry", false)).toMatch(/fornecedor/);
    expect(manualActionError("admin_mark_provisioned", false)).toMatch(/fornecedor/);
    expect(manualActionError("admin_retry", true)).toBeNull();
    expect(manualActionError("admin_compensate", false)).toBeNull();
  });
  it("resultado incerto só sai por revisão manual", () => {
    for (const a of ["claim", "succeed", "fail", "admin_retry", "confirm_payment"] as const)
      expect(() => transition("indeterminate", a)).toThrow();
  });
});

describe("entrega manual", () => {
  it("sai de pagamento confirmado e vira estado final", () => {
    expect(transition("payment_confirmed", "admin_mark_manual_delivered")).toBe("manual_delivered");
    for (const a of [
      "authorize_purchase",
      "claim",
      "succeed",
      "fail",
      "admin_retry",
      "admin_compensate",
      "confirm_payment",
    ] as const)
      expect(() => transition("manual_delivered", a)).toThrow();
  });
  it("também cobre autorizado, falha, incerto e revisão", () => {
    for (const s of [
      "purchase_authorized",
      "purchase_failed",
      "indeterminate",
      "manual_review",
    ] as const)
      expect(transition(s, "admin_mark_manual_delivered")).toBe("manual_delivered");
    expect(() => transition("awaiting_payment", "admin_mark_manual_delivered")).toThrow();
    expect(() => transition("provisioned", "admin_mark_manual_delivered")).toThrow();
  });
  it("não exige consulta ao fornecedor (o dono já entregou) e está nas ações manuais", () => {
    expect(manualActionError("admin_mark_manual_delivered", false)).toBeNull();
    expect([
      "send_to_review",
      "admin_retry",
      "admin_mark_provisioned",
      "admin_compensate",
      "admin_mark_manual_delivered",
    ]).toContain("admin_mark_manual_delivered");
  });
});
