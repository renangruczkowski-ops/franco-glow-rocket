import { isTestAccount, isTestProduct, type RevenueOrder } from "@/lib/finance-metrics";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (t: any) => any };

/** IDs das contas de teste (equipe, QA e nomes de teste) — fora de clientes, pedidos e chamados reais. */
export async function testAccountIds(db: Db): Promise<Set<string>> {
  const [profiles, roles] = await Promise.all([
    db.from("profiles").select("user_id,username,is_qa_account").limit(20000),
    db.from("user_roles").select("user_id").limit(5000),
  ]);
  if (profiles.error || roles.error)
    throw new Error("Não foi possível separar as contas de teste.");
  const staff = new Set<string>((roles.data ?? []).map((r: { user_id: string }) => r.user_id));
  const ids = new Set<string>(staff);
  for (const p of profiles.data ?? [])
    if (
      isTestAccount({
        username: p.username,
        is_qa_account: p.is_qa_account,
        staff: staff.has(p.user_id),
      })
    )
      ids.add(p.user_id);
  return ids;
}

/** Marca pedidos de conta de teste ou com produto de teste; só os demais entram nos números reais. */
export async function annotateTestOrders<T extends RevenueOrder & { user_id?: string | null }>(
  db: Db,
  orders: T[],
  accounts?: Set<string>,
): Promise<Array<T & { test_reason?: string | null }>> {
  if (!orders.length) return orders;
  const testIds = accounts ?? (await testAccountIds(db));
  const ids = orders.map((o) => o.id);
  const items: Array<{ order_id: string; product_name: string | null; product_id: number | null }> =
    [];
  for (let i = 0; i < ids.length; i += 200) {
    const r = await db
      .from("order_items")
      .select("order_id,product_name,product_id")
      .in("order_id", ids.slice(i, i + 200));
    if (r.error) throw new Error("Não foi possível separar os produtos de teste.");
    items.push(...(r.data ?? []));
  }
  const productIds = [
    ...new Set(items.map((i) => i.product_id).filter((v): v is number => v != null)),
  ];
  const sandbox = new Set<number>();
  if (productIds.length) {
    const r = await db.from("products").select("id,is_sandbox,name").in("id", productIds);
    if (r.error) throw new Error("Não foi possível separar os produtos de teste.");
    for (const p of r.data ?? []) if (isTestProduct(p)) sandbox.add(p.id);
  }
  const testOrder = new Set<string>();
  for (const it of items)
    if (
      isTestProduct({ name: it.product_name }) ||
      (it.product_id != null && sandbox.has(it.product_id))
    )
      testOrder.add(it.order_id);
  return orders.map((o) => {
    const courtesy = ((o.benefit_snapshot ?? {}) as Record<string, unknown>)["courtesy"] === true;
    const reason =
      o.user_id && testIds.has(o.user_id)
        ? "test_account"
        : testOrder.has(o.id)
          ? "test_product"
          : courtesy
            ? "courtesy"
            : null;
    return reason ? { ...o, test_reason: reason } : o;
  });
}
