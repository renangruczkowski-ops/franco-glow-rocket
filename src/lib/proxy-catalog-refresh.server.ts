// Atualização automática (somente leitura) dos detalhes dos planos de Proxy ligados ao fornecedor.
// Sem isso o detalhe passa de 24 h e os planos somem da vitrine como "indisponíveis".
import { extractSupplierOptions } from "@/lib/proxybr-catalog";

/** Detalhes com mais de 6 h são relidos; a vitrine só recusa acima de 24 h. */
export const AUTO_DETAIL_TTL_MS = 6 * 60 * 60 * 1000;

type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

/** Relê GET /plans/{slug} dos planos ativos com detalhe vencido. Nunca compra, renova ou altera preços. */
export async function refreshDueProxyPlanDetails(
  db: Db,
  max = 4,
): Promise<{ updated: number; failed: number; due: number }> {
  const { data: plans, error } = await db
    .from("proxy_plans")
    .select("supplier_slug")
    .eq("active", true)
    .not("supplier_slug", "is", null);
  if (error) throw new Error("plans");
  const slugs = [
    ...new Set(
      (plans ?? [])
        .map((p) => (p as { supplier_slug: string | null }).supplier_slug)
        .filter((s): s is string => Boolean(s)),
    ),
  ];
  if (!slugs.length) return { updated: 0, failed: 0, due: 0 };
  const { data: rows, error: catError } = await db
    .from("proxy_supplier_catalog" as never)
    .select("slug,detail_fetched_at,removed_at")
    .in("slug", slugs);
  if (catError) throw new Error("catalog");
  const now = Date.now();
  const due = (
    (rows ?? []) as unknown as {
      slug: string;
      detail_fetched_at: string | null;
      removed_at: string | null;
    }[]
  )
    .filter(
      (r) =>
        !r.removed_at &&
        (!r.detail_fetched_at ||
          now - new Date(r.detail_fetched_at).getTime() > AUTO_DETAIL_TTL_MS),
    )
    .slice(0, max);
  if (!due.length) return { updated: 0, failed: 0, due: 0 };
  const { proxyBrFromEnv, ProxyBrError } = await import("@/lib/proxybr.server");
  const client = await proxyBrFromEnv();
  let updated = 0;
  let failed = 0;
  for (const r of due) {
    try {
      const body = await client.plan(r.slug);
      const { error: saveError } = await db
        .from("proxy_supplier_catalog" as never)
        .update({
          detail: body,
          supplier_options: extractSupplierOptions(body),
          detail_fetched_at: new Date().toISOString(),
        } as never)
        .eq("slug", r.slug);
      if (saveError) failed++;
      else updated++;
    } catch (e) {
      failed++;
      if (
        e instanceof ProxyBrError &&
        (e.code === "rate_limited" || e.code === "not_configured" || e.code === "unauthorized")
      )
        break;
    }
  }
  return { updated, failed, due: due.length };
}
