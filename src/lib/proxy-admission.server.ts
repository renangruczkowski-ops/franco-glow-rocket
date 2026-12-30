/** Durable Proxy-only admissions. Dormant until an independently authorized rollout. */
type Db = { rpc: (name: never, args: never) => PromiseLike<{ data: unknown; error: unknown }> };
export async function withProxyAdmission<T>(
  db: Db,
  kind: "order" | "pix" | "wallet" | "supplier",
  subscriptionId: string | null,
  work: () => Promise<T>,
  blocked?: () => T,
): Promise<T> {
  if (process.env["PROXY_ADMISSION_BARRIER_ENABLED"] !== "true") return work();
  const lease = crypto.randomUUID();
  const { data, error } = await db.rpc(
    "proxy_admission_begin" as never,
    { p_id: lease, p_kind: kind, p_subscription: subscriptionId } as never,
  );
  if (error) throw new Error("Proteção de compras de Proxy indisponível. Tente mais tarde.");
  if (data !== true) {
    if (blocked) return blocked();
    throw new Error(
      "Novas compras de Proxy estão temporariamente pausadas. Pagamentos já emitidos continuam sendo conferidos.",
    );
  }
  try {
    const result = await work();
    const saved = await db.rpc(
      "proxy_admission_finish" as never,
      { p_id: lease, p_uncertain: false } as never,
    );
    if (saved.error) throw new Error("Operação registrada para conferência; não repita a compra.");
    return result;
  } catch (error) {
    await db.rpc("proxy_admission_finish" as never, { p_id: lease, p_uncertain: true } as never);
    throw error;
  }
}

/** Bounded resumption of paid rows; not scheduled or invoked during preparation. */
export async function resumeProxyQueue(
  db: Parameters<typeof import("./proxy-checkout.server").autoFulfill>[0],
  limit = 20,
) {
  const { data, error } = await db
    .from("proxy_fulfillments")
    .select("subscription_id,state,attempt_count,supplier_order_uuid,is_qa")
    .eq("state", "payment_confirmed")
    .eq("is_qa", false)
    .order("created_at")
    .limit(Math.min(20, Math.max(1, limit)));
  if (error) throw new Error("Não foi possível consultar a fila de Proxy.");
  const { autoFulfill } = await import("./proxy-checkout.server");
  const results: { id: string; delivery: string }[] = [];
  for (const row of data ?? []) {
    if (row.attempt_count > 0 || row.supplier_order_uuid) continue;
    results.push({ id: row.subscription_id, delivery: await autoFulfill(db, row.subscription_id) });
  }
  return results;
}
