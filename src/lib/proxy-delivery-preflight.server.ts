// Verifica, antes de qualquer compra no fornecedor, se as funções de gravação da entrega existem
// e aceitam o servidor. As sondas usam um ID inexistente: nada é gravado e nenhum pedido é tocado.
type Rpc = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

const PROBE_ID = "00000000-0000-4000-8000-000000000000";
const PROBE_OP = "preflight-probe-op";

const PROBES: {
  fn: string;
  args: Record<string, unknown>;
  ok: (r: { data: unknown; error: { code?: string; message?: string } | null }) => boolean;
}[] = [
  {
    fn: "proxy_fulfillment_claim",
    args: { p_id: PROBE_ID },
    ok: (r) => !r.error && r.data === false,
  },
  {
    fn: "proxy_delivery_remember",
    args: { p_subscription: PROBE_ID, p_supplier_uuid: PROBE_OP },
    ok: (r) => !!r.error?.message?.includes("INVALID_OPERATION"),
  },
  {
    fn: "proxy_delivery_commit",
    args: {
      p_subscription: PROBE_ID,
      p_supplier_uuid: PROBE_OP,
      p_credentials: [],
      p_reason: "preflight",
      p_starts_at: null,
      p_expires_at: null,
    },
    ok: (r) => !!r.error?.message?.includes("INVALID_DELIVERY_STATE"),
  },
  {
    fn: "proxy_lifecycle_sync",
    args: {
      p_subscription: PROBE_ID,
      p_supplier_uuid: PROBE_OP,
      p_status: "active",
      p_starts_at: null,
      p_expires_at: null,
    },
    ok: (r) => !!r.error?.message?.includes("INVALID_LIFECYCLE_STATE"),
  },
];

export type PreflightResult =
  | { ok: true }
  | {
      ok: false;
      code:
        | "delivery_functions_missing"
        | "delivery_functions_denied"
        | "delivery_functions_incompatible";
      reason: string;
    };

export async function checkDeliveryFunctions(db: Rpc): Promise<PreflightResult> {
  for (const p of PROBES) {
    let r: { data: unknown; error: { code?: string; message?: string } | null };
    try {
      r = await db.rpc(p.fn, p.args);
    } catch {
      r = { data: null, error: { code: "network", message: "sonda falhou" } };
    }
    if (p.ok(r)) continue;
    const code = r.error?.code ?? "";
    if (code === "PGRST202" || code === "42883")
      return {
        ok: false,
        code: "delivery_functions_missing",
        reason: `Função de entrega ausente (${p.fn}); compra bloqueada sem gasto.`,
      };
    if (code === "42501")
      return {
        ok: false,
        code: "delivery_functions_denied",
        reason: `Permissão negada na função de entrega (${p.fn}); compra bloqueada sem gasto.`,
      };
    return {
      ok: false,
      code: "delivery_functions_incompatible",
      reason: `Função de entrega incompatível (${p.fn}); compra bloqueada sem gasto.`,
    };
  }
  return { ok: true };
}

/** Registra o bloqueio no acompanhamento, sem mudar o estado do pedido nem o pagamento. */
export async function recordPreflightBlock(
  db: unknown,
  fulfillmentId: string,
  state: string,
  res: Exclude<PreflightResult, { ok: true }>,
) {
  const d = db as {
    from: (t: string) => {
      update: (v: unknown) => { eq: (k: string, v: string) => PromiseLike<unknown> };
      insert: (v: unknown) => PromiseLike<unknown>;
    };
  };
  await d
    .from("proxy_fulfillments")
    .update({
      last_error_code: res.code,
      last_error: res.reason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", fulfillmentId);
  await d.from("proxy_fulfillment_events").insert({
    fulfillment_id: fulfillmentId,
    from_state: state,
    to_state: state,
    reason: `${res.code}: ${res.reason}`,
  });
}
