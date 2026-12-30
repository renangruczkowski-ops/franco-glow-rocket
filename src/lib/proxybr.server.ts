// Cliente somente leitura da API v1 do fornecedor de Proxy. Server-only.
// Nesta etapa NÃO existem métodos de compra, renovação, cancelamento, rotação ou recarga.

export const PROXYBR_BASE_URL = "https://portal.proxybr.com.br/api/v1";
export const PROXYBR_RATE_LIMIT = 60;

export const PROXYBR_READ_PATHS = [
  "/auth/me",
  "/plans",
  "/use-cases",
  "/residential/geo",
  "/residential/availability",
  "/balance",
] as const;

export class ProxyBrError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "not_configured"
      | "rate_limited"
      | "unauthorized"
      | "timeout"
      | "http"
      | "network"
      | "forbidden_path",
    public readonly retryAfter?: number,
    public readonly status?: number,
  ) {
    super(message);
  }
}

type Deps = {
  token: string | undefined;
  fetchImpl?: typeof fetch;
  takeSlot?: () => Promise<number>; // retorna segundos de espera (0 = liberado)
  timeoutMs?: number;
  onRateLimited?: (retryAfterSeconds: number) => Promise<void> | void;
  log?: (e: {
    operation: string;
    outcome: string;
    duration_ms: number;
    message?: string;
  }) => Promise<void> | void;
};

function isAllowedPath(path: string) {
  const base = path.split("?")[0]!;
  return (
    PROXYBR_READ_PATHS.some((p) => base === p) ||
    /^\/plans\/[A-Za-z0-9_-]{1,80}$/.test(base) ||
    /^\/orders\/[A-Za-z0-9-]{8,80}$/.test(base)
  );
}

export function createProxyBrClient(deps: Deps) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  async function get<T = unknown>(path: string): Promise<T> {
    if (!deps.token)
      throw new ProxyBrError(
        "Integração com o fornecedor ainda não configurada.",
        "not_configured",
      );
    if (!isAllowedPath(path))
      throw new ProxyBrError("Operação não permitida nesta fase.", "forbidden_path");
    if (deps.takeSlot) {
      const wait = await deps.takeSlot();
      if (wait > 0)
        throw new ProxyBrError(
          "Limite de consultas ao fornecedor atingido. Tente em instantes.",
          "rate_limited",
          wait,
        );
    }
    const started = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), deps.timeoutMs ?? 10_000);
    const op = `GET ${path.split("?")[0]}`;
    try {
      const res = await fetchImpl(`${PROXYBR_BASE_URL}${path}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${deps.token}`, Accept: "application/json" },
        signal: ctrl.signal,
      });
      const duration = Date.now() - started;
      if (res.status === 429) {
        const ra = Number(res.headers.get("Retry-After") ?? "60");
        const wait = Number.isFinite(ra) && ra > 0 ? ra : 60;
        await deps.log?.({ operation: op, outcome: "rate_limited", duration_ms: duration });
        await deps.onRateLimited?.(wait);
        throw new ProxyBrError(
          "Fornecedor pediu para aguardar antes de nova consulta.",
          "rate_limited",
          wait,
          429,
        );
      }
      if (res.status === 401 || res.status === 403) {
        await deps.log?.({ operation: op, outcome: "unauthorized", duration_ms: duration });
        throw new ProxyBrError(
          "Credencial do fornecedor recusada.",
          "unauthorized",
          undefined,
          res.status,
        );
      }
      if (!res.ok) {
        await deps.log?.({
          operation: op,
          outcome: "error",
          duration_ms: duration,
          message: `HTTP ${res.status}`,
        });
        throw new ProxyBrError(
          `Fornecedor respondeu com erro (${res.status}).`,
          "http",
          undefined,
          res.status,
        );
      }
      const body = (await res.json()) as T;
      await deps.log?.({ operation: op, outcome: "ok", duration_ms: duration });
      return body;
    } catch (e) {
      if (e instanceof ProxyBrError) throw e;
      const aborted = (e as Error)?.name === "AbortError";
      await deps.log?.({
        operation: op,
        outcome: aborted ? "timeout" : "network",
        duration_ms: Date.now() - started,
      });
      throw new ProxyBrError(
        aborted ? "Fornecedor não respondeu a tempo." : "Falha de rede ao consultar o fornecedor.",
        aborted ? "timeout" : "network",
      );
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    me: () => get("/auth/me"),
    plans: () => get("/plans"),
    plan: (slug: string) => get(`/plans/${encodeURIComponent(slug)}`),
    useCases: () => get("/use-cases"),
    residentialGeo: () => get("/residential/geo"),
    residentialAvailability: (country = "BR") =>
      get(`/residential/availability?country=${encodeURIComponent(country)}`),
    balance: () => get("/balance"),
    /** Leitura de um pedido já existente (status, validade, proxies). Não gera cobrança. */
    getOrder: (uuid: string) => get(`/orders/${encodeURIComponent(uuid)}`),
  };
}

/** Lê do cache (tabela) ou consulta GET e guarda por ttl segundos. Compartilha o limite de 60/min. */
export async function cachedGet<T = unknown>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
): Promise<{ body: T; cached: boolean; fetched_at: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("proxy_supplier_cache" as never)
    .select("body,fetched_at,expires_at")
    .eq("provider", "proxybr")
    .eq("cache_key", key)
    .maybeSingle();
  const row = data as { body: T; fetched_at: string; expires_at: string } | null;
  if (row && new Date(row.expires_at).getTime() > Date.now())
    return { body: row.body, cached: true, fetched_at: row.fetched_at };
  const body = await fetcher();
  const now = new Date();
  await supabaseAdmin.from("proxy_supplier_cache" as never).upsert({
    provider: "proxybr",
    cache_key: key,
    body,
    fetched_at: now.toISOString(),
    expires_at: new Date(now.getTime() + ttlSeconds * 1000).toISOString(),
  } as never);
  return { body, cached: false, fetched_at: now.toISOString() };
}

/** Cliente configurado com segredo, limite persistido no banco e log sem dados sensíveis. */
export async function proxyBrFromEnv() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return createProxyBrClient({
    token: process.env["PROXYBR_API_TOKEN"],
    takeSlot: async () => {
      const { data, error } = await supabaseAdmin.rpc(
        "proxy_supplier_take_slot" as never,
        { p_provider: "proxybr", p_limit: PROXYBR_RATE_LIMIT } as never,
      );
      if (error) throw new ProxyBrError("Controle de limite indisponível.", "network");
      return Number(data ?? 0);
    },
    onRateLimited: async (sec) => {
      await supabaseAdmin.rpc(
        "proxy_supplier_set_backoff" as never,
        { p_provider: "proxybr", p_seconds: sec } as never,
      );
    },
    log: async (e) => {
      await supabaseAdmin.from("integration_logs").insert({
        provider: "proxybr",
        operation: e.operation,
        outcome: e.outcome,
        duration_ms: e.duration_ms,
        message: e.message ?? null,
        environment: "sandbox",
      });
    },
  });
}
