// Contrato das operações de escrita da API v1 do fornecedor (compra, renovação, auto-renovação).
// Módulo puro: monta corpos, valida respostas e classifica erros. Não faz rede.
import { z } from "zod";
import type { ProductKind } from "@/lib/proxy-pricing";

export type OrderInput = {
  kind: ProductKind;
  planSlug: string;
  quantity?: number | null;
  useCase?: string | null;
  protocol?: string | null;
  locationCode?: string | null;
  bandwidthMbps?: number | null;
  trafficGb?: number | null;
  countryId?: string | number | null;
  periodId?: string | number | null;
  operatorId?: string | number | null;
  rotationId?: string | number | null;
};

const slug = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const posInt = z.number().int().positive().max(10_000);
const id = z.union([z.string().min(1).max(80), z.number().int()]);

/** Monta o corpo exato de POST /orders por família; campos alheios ao tipo são recusados. */
export function buildOrderBody(input: OrderInput): Record<string, string | number> {
  const s = slug.parse(input.planSlug);
  const present = (k: keyof OrderInput) =>
    input[k] !== undefined && input[k] !== null && input[k] !== "";
  const allowed: Record<ProductKind, (keyof OrderInput)[]> = {
    datacenter: ["quantity", "useCase", "protocol", "locationCode", "bandwidthMbps"],
    residential: ["trafficGb"],
    isp: ["quantity", "countryId", "periodId", "operatorId", "rotationId"],
    mobile: ["quantity", "countryId", "periodId", "operatorId", "rotationId"],
  };
  const all: (keyof OrderInput)[] = [
    "quantity",
    "useCase",
    "protocol",
    "locationCode",
    "bandwidthMbps",
    "trafficGb",
    "countryId",
    "periodId",
    "operatorId",
    "rotationId",
  ];
  for (const k of all)
    if (present(k) && !allowed[input.kind].includes(k))
      throw new Error(`Campo ${k} não se aplica a ${input.kind}.`);

  const body: Record<string, string | number> = { plan_slug: s };
  if (input.kind === "residential") {
    body["traffic_gb"] = posInt.parse(input.trafficGb);
    return body;
  }
  body["quantity"] = posInt.parse(input.quantity);
  if (input.kind === "datacenter") {
    if (present("useCase")) body["use_case"] = z.string().min(1).max(60).parse(input.useCase);
    if (present("protocol")) body["protocol"] = z.string().min(1).max(20).parse(input.protocol);
    if (present("locationCode"))
      body["location_code"] = z.string().min(1).max(20).parse(input.locationCode);
    if (present("bandwidthMbps")) body["bandwidth_limit_mbps"] = posInt.parse(input.bandwidthMbps);
    return body;
  }
  body["country_id"] = id.parse(input.countryId);
  body["period_id"] = id.parse(input.periodId);
  if (present("operatorId")) body["operator_id"] = id.parse(input.operatorId);
  if (present("rotationId")) body["rotation_id"] = id.parse(input.rotationId);
  return body;
}

/** Converte a configuração salva no pedido Franco no contrato do fornecedor (códigos, nunca rótulos). */
export function orderInputFromConfig(
  kind: ProductKind,
  planSlug: string,
  config: Record<string, unknown>,
  useCase?: string | null,
): OrderInput {
  const s = (k: string) =>
    typeof config[k] === "string" || typeof config[k] === "number"
      ? (config[k] as string | number)
      : null;
  const n = (k: string) => {
    const v = Number(config[k]);
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  if (kind === "residential") return { kind, planSlug, trafficGb: n("traffic_gb") };
  if (kind === "datacenter") {
    const code = s("location_code");
    if (config["location"] && !code) throw new Error("Localização sem código do fornecedor.");
    const proto =
      typeof config["protocol"] === "string"
        ? (config["protocol"] as string).toLowerCase().includes("socks")
          ? "socks5"
          : "http"
        : null;
    return {
      kind,
      planSlug,
      quantity: n("quantity"),
      useCase: useCase ?? null,
      protocol: proto,
      locationCode: code == null ? null : String(code),
      bandwidthMbps: n("bandwidth_limit_mbps"),
    };
  }
  const country = s("country_id");
  const period = s("period_id");
  if (country == null || period == null)
    throw new Error("País ou período sem código do fornecedor.");
  const numeric = (v: string | number | null) =>
    v != null && /^\d+$/.test(String(v)) ? Number(v) : v;
  return {
    kind,
    planSlug,
    quantity: n("quantity"),
    countryId: numeric(country),
    periodId: period,
    operatorId: numeric(s("operator_id")),
    rotationId: numeric(s("rotation_id")),
  };
}

const proxySchema = z
  .object({
    id: id.optional(),
    uuid: z.string().max(80).optional(),
    short_id: id.optional(),
    proxy_string: z.string().min(1).max(500).nullable().optional(),
    proxy_string_socks5: z.string().max(500).nullable().optional(),
    host: z.string().max(255).nullable().optional(),
    ip: z.string().max(64).nullable().optional(),
    ipv6: z.string().max(64).nullable().optional(),
    node_dns_name: z.string().max(255).nullable().optional(),
    port: z.number().int().min(1).max(65535).nullable().optional(),
    port_http: z.number().int().min(1).max(65535).nullable().optional(),
    port_socks5: z.number().int().min(1).max(65535).nullable().optional(),
    username: z.string().max(255).nullable().optional(),
    password: z.string().max(255).nullable().optional(),
    protocol: z.string().max(20).nullable().optional(),
    status: z.string().max(40).nullable().optional(),
    expires_at: z.string().nullable().optional(),
  })
  .passthrough();

const orderSchema = z
  .object({
    uuid: z.string().min(8).max(80),
    code: z.string().max(40).nullable().optional(),
    status: z.string().max(40).nullable().optional(),
    starts_at: z.string().nullable().optional(),
    expires_at: z.string().nullable().optional(),
    proxies: z.array(proxySchema).max(10_000).nullable().default([]),
  })
  .passthrough();

export type SupplierProxy = z.infer<typeof proxySchema>;
export type SupplierOrder = {
  uuid: string;
  code: string | null;
  status: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  proxies: SupplierProxy[];
};

/**
 * Pedidos ISP/Mobile chegam com `proxies` vazio e a lista real em `isp_mobile.proxies`,
 * com nomes próprios (remote_id, login, port_socks, proxy_string_socks). Normaliza para o
 * formato comum sem inventar nada: só renomeia campos que o fornecedor realmente enviou.
 */
function withIspMobileProxies(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const o = raw as Record<string, unknown>;
  const top = Array.isArray(o["proxies"]) ? (o["proxies"] as unknown[]) : [];
  const nested = (o["isp_mobile"] as { proxies?: unknown } | null | undefined)?.proxies;
  if (top.length > 0 || !Array.isArray(nested)) return raw;
  const proxies = nested.map((p) => {
    if (!p || typeof p !== "object") return p;
    const x = p as Record<string, unknown>;
    return {
      ...x,
      short_id: x["short_id"] ?? x["remote_id"] ?? x["proxy_uid"],
      username: x["username"] ?? x["login"],
      port_socks5: x["port_socks5"] ?? x["port_socks"],
      proxy_string_socks5: x["proxy_string_socks5"] ?? x["proxy_string_socks"],
    };
  });
  return { ...o, proxies };
}

/** Aceita { data: {...} } ou o objeto direto. Formato inesperado = erro (tratado como indeterminado). */
export function parseOrderResponse(body: unknown): SupplierOrder {
  const raw =
    body && typeof body === "object" && "data" in (body as object)
      ? (body as { data: unknown }).data
      : body;
  const r = orderSchema.safeParse(withIspMobileProxies(raw));
  if (!r.success)
    throw new MutationError("Resposta do fornecedor em formato inesperado.", "bad_response", true);
  return {
    uuid: r.data.uuid,
    code: r.data.code ?? null,
    status: r.data.status ?? null,
    startsAt: r.data.starts_at ?? null,
    expiresAt: r.data.expires_at ?? null,
    proxies: r.data.proxies ?? [],
  };
}

/** Campos de conexão realmente devolvidos pelo fornecedor (GET /orders/{uuid}). Guardado só cifrado. */
export function credentialPayload(p: SupplierProxy) {
  return {
    host: p.node_dns_name ?? p.host ?? p.ip ?? null,
    ip: p.ip ?? p.ipv6 ?? null,
    port_http: p.port_http ?? p.port ?? null,
    port_socks5: p.port_socks5 ?? null,
    username: p.username ?? null,
    password: p.password ?? null,
    protocol: p.protocol ?? null,
    proxy_string: p.proxy_string ?? null,
    proxy_string_socks5: p.proxy_string_socks5 ?? null,
    status: p.status ?? null,
    expires_at: p.expires_at ?? null,
  };
}

/** Status do pedido no fornecedor → status Franco. Desconhecido = null (não altera). */
export function mapSupplierStatus(
  s: string | null,
): "active" | "renewal_window" | "expired" | "cancelled" | "provisioning" | null {
  switch (s) {
    case "active":
      return "active";
    case "pending_renewal":
      return "renewal_window";
    case "expired":
      return "expired";
    case "cancelled":
      return "cancelled";
    case "pending":
    case "provisioning":
      return "provisioning";
    default:
      return null;
  }
}

export type MutationErrorCode =
  | "gate_closed"
  | "qa_blocked"
  | "not_configured"
  | "insufficient_balance"
  | "unauthorized"
  | "whatsapp_not_verified"
  | "rate_limited"
  | "validation"
  | "timeout"
  | "network"
  | "http"
  | "bad_response"
  | "forbidden_path"
  | "supplier_hold";

/** indeterminate=true: não sabemos se o fornecedor executou; nunca repetir automaticamente. */
export class MutationError extends Error {
  constructor(
    message: string,
    public readonly code: MutationErrorCode,
    public readonly indeterminate = false,
    public readonly retryAfter?: number,
    public readonly status?: number,
  ) {
    super(message);
  }
}

export function classifyHttpError(
  status: number,
  body: unknown,
  retryAfterHeader: string | null,
): MutationError {
  const code =
    body && typeof body === "object"
      ? String(
          (body as { error?: unknown; code?: unknown }).error ??
            (body as { code?: unknown }).code ??
            "",
        )
      : "";
  if (status === 402 || code === "insufficient_balance")
    return new MutationError(
      "Saldo do fornecedor insuficiente.",
      "insufficient_balance",
      false,
      undefined,
      status,
    );
  if (status === 401)
    return new MutationError(
      "Credencial do fornecedor recusada.",
      "unauthorized",
      false,
      undefined,
      status,
    );
  if (status === 403 && code === "whatsapp_not_verified")
    return new MutationError(
      "Conta do fornecedor sem WhatsApp verificado.",
      "whatsapp_not_verified",
      false,
      undefined,
      status,
    );
  if (status === 403)
    return new MutationError(
      "Operação recusada pelo fornecedor.",
      "unauthorized",
      false,
      undefined,
      status,
    );
  if (status === 429) {
    const ra = Number(retryAfterHeader ?? "60");
    return new MutationError(
      "Fornecedor pediu para aguardar.",
      "rate_limited",
      false,
      Number.isFinite(ra) && ra > 0 ? ra : 60,
      status,
    );
  }
  if (status === 400 || status === 422)
    return new MutationError(
      "Fornecedor recusou os dados do pedido.",
      "validation",
      false,
      undefined,
      status,
    );
  // 5xx: o fornecedor pode ter executado antes de falhar.
  return new MutationError(
    `Fornecedor respondeu com erro (${status}).`,
    "http",
    status >= 500,
    undefined,
    status,
  );
}

/**
 * Renovação parcial: a API revoga todo proxy ativo omitido de proxy_short_ids.
 * Exige que a lista de revogação confirmada seja exatamente o conjunto omitido.
 */
export function planRenewal(
  activeShortIds: string[],
  keepShortIds: string[] | null,
  confirmedRevoke: string[],
): { proxy_short_ids?: string[]; revoked: string[] } {
  const active = new Set(activeShortIds);
  if (keepShortIds === null) {
    if (confirmedRevoke.length)
      throw new Error("Renovação total não revoga nada; confirmação inesperada.");
    return { revoked: [] };
  }
  const keep = new Set(keepShortIds);
  for (const k of keep)
    if (!active.has(k)) throw new Error(`Proxy ${k} não está ativo neste pedido.`);
  if (keep.size === 0) throw new Error("Renovação sem nenhum proxy mantido não é permitida.");
  const revoked = activeShortIds.filter((s) => !keep.has(s)).sort();
  const confirmed = [...new Set(confirmedRevoke)].sort();
  if (revoked.length !== confirmed.length || revoked.some((r, i) => r !== confirmed[i])) {
    throw new Error(`Confirme a revogação exata de: ${revoked.join(", ") || "nenhum"}.`);
  }
  return { proxy_short_ids: [...keep].sort(), revoked };
}

export type MutationGate = { enabled: boolean; renewEnabled: boolean; autoRenewEnabled: boolean };

/** Lê as travas do servidor. Tudo desligado por padrão; só "true" literal liga. */
export function readMutationGate(env: Record<string, string | undefined>): MutationGate {
  return {
    enabled: env["PROXYBR_MUTATIONS_ENABLED"] === "true",
    renewEnabled: env["PROXYBR_RENEW_ENABLED"] === "true",
    autoRenewEnabled: env["PROXYBR_AUTO_RENEW_ENABLED"] === "true",
  };
}
