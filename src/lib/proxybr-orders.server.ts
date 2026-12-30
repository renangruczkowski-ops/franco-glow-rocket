// Adaptador server-only das escritas no fornecedor. Travas: gate de ambiente + bloqueio QA.
// Sem retentativa automática: timeout/5xx/resposta estranha viram "indeterminado".
import {
  MutationError,
  buildOrderBody,
  classifyHttpError,
  parseOrderResponse,
  planRenewal,
  readMutationGate,
  type MutationGate,
  type OrderInput,
  type SupplierOrder,
} from "@/lib/proxybr-orders";
import { PROXYBR_BASE_URL } from "@/lib/proxybr.server";

type Deps = {
  token: string | undefined;
  gate: MutationGate;
  fetchImpl?: typeof fetch;
  takeSlot?: () => Promise<number>;
  onRateLimited?: (sec: number) => Promise<void> | void;
  timeoutMs?: number;
  /** Trava do fornecedor (pausa de implantação). Cobre renew/auto-renew, que não passam pela claim. */
  assertNotHeld?: () => Promise<void>;
};

type HoldClient = {
  rpc: (
    fn: string,
    args?: Record<string, never>,
  ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

/** Consulta proxy_supplier_hold_active. Função ausente (banco anterior à trava) = sem trava;
 *  qualquer outra falha bloqueia sem gasto (indeterminado: nunca arriscar compra sem saber). */
export async function assertSupplierNotHeld(db: HoldClient): Promise<void> {
  const { data, error } = await db.rpc("proxy_supplier_hold_active", {});
  if (error) {
    if (
      error.code === "PGRST202" ||
      error.code === "42883" ||
      /function .* does not exist|not found/i.test(error.message ?? "")
    )
      return;
    throw new MutationError("Verificação da trava do fornecedor indisponível.", "network", true);
  }
  if (data === true)
    throw new MutationError(
      "Compras e renovações no fornecedor pausadas por decisão administrativa.",
      "supplier_hold",
    );
}

export function createProxyBrOrderClient(deps: Deps) {
  const fetchImpl = deps.fetchImpl ?? fetch;

  async function post(
    path: string,
    body: unknown,
    ctx: { isQa: boolean; gateKey: keyof MutationGate },
  ): Promise<unknown> {
    if (!deps.gate.enabled || !deps.gate[ctx.gateKey])
      throw new MutationError("Operação com o fornecedor desligada no servidor.", "gate_closed");
    if (ctx.isQa)
      throw new MutationError("Pedidos de teste nunca são enviados ao fornecedor.", "qa_blocked");
    if (!deps.token)
      throw new MutationError("Integração com o fornecedor não configurada.", "not_configured");
    await deps.assertNotHeld?.();
    if (!/^\/orders(\/[A-Za-z0-9-]{8,80}\/(renew|auto-renew))?$/.test(path))
      throw new MutationError("Operação não permitida.", "forbidden_path");
    if (deps.takeSlot) {
      const wait = await deps.takeSlot();
      if (wait > 0)
        throw new MutationError(
          "Limite de chamadas ao fornecedor atingido.",
          "rate_limited",
          false,
          wait,
        );
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), deps.timeoutMs ?? 20_000);
    let res: Response;
    try {
      res = await fetchImpl(`${PROXYBR_BASE_URL}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${deps.token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      const aborted = (e as Error)?.name === "AbortError";
      // O pedido pode ter chegado ao fornecedor: indeterminado.
      throw new MutationError(
        aborted ? "Fornecedor não respondeu a tempo." : "Falha de rede com o fornecedor.",
        aborted ? "timeout" : "network",
        true,
      );
    } finally {
      clearTimeout(timer);
    }
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    if (!res.ok) {
      const err = classifyHttpError(res.status, json, res.headers.get("Retry-After"));
      if (err.code === "rate_limited" && err.retryAfter) await deps.onRateLimited?.(err.retryAfter);
      throw err;
    }
    return json;
  }

  return {
    async createOrder(input: OrderInput, isQa: boolean): Promise<SupplierOrder> {
      const body = buildOrderBody(input);
      return parseOrderResponse(await post("/orders", body, { isQa, gateKey: "enabled" }));
    },
    async renew(
      uuid: string,
      args: {
        isQa: boolean;
        activeShortIds: string[];
        keepShortIds: string[] | null;
        confirmedRevoke: string[];
      },
    ): Promise<SupplierOrder> {
      const plan = planRenewal(args.activeShortIds, args.keepShortIds, args.confirmedRevoke);
      const body = plan.proxy_short_ids ? { proxy_short_ids: plan.proxy_short_ids } : {};
      return parseOrderResponse(
        await post(`/orders/${uuid}/renew`, body, { isQa: args.isQa, gateKey: "renewEnabled" }),
      );
    },
    async setAutoRenew(uuid: string, enabled: boolean, isQa: boolean): Promise<void> {
      await post(`/orders/${uuid}/auto-renew`, { enabled }, { isQa, gateKey: "autoRenewEnabled" });
    },
  };
}

export async function proxyBrOrdersFromEnv() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return createProxyBrOrderClient({
    token: process.env["PROXYBR_API_TOKEN"],
    gate: readMutationGate(process.env),
    takeSlot: async () => {
      const { data, error } = await supabaseAdmin.rpc(
        "proxy_supplier_take_slot" as never,
        { p_provider: "proxybr", p_limit: 60 } as never,
      );
      if (error) throw new MutationError("Controle de limite indisponível.", "network");
      return Number(data ?? 0);
    },
    onRateLimited: async (sec) => {
      await supabaseAdmin.rpc(
        "proxy_supplier_set_backoff" as never,
        { p_provider: "proxybr", p_seconds: sec } as never,
      );
    },
    assertNotHeld: () => assertSupplierNotHeld(supabaseAdmin as unknown as HoldClient),
  });
}
