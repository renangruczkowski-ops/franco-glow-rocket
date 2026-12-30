import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { csvRow } from "@/lib/csv-safe";

const daysSchema = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30),
});

type EventRow = {
  created_at: string;
  event: string;
  session_id: string | null;
  page: string | null;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  utm_source: string | null;
  referrer: string | null;
};

const dayKey = (value: string) => new Date(value).toISOString().slice(0, 10);

function top(rows: EventRow[], pick: (row: EventRow) => string | null, limit = 10) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = pick(row);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

export type AnalyticsOverview = {
  rangeDays: number;
  totals: Record<
    | "pageViews"
    | "sessions"
    | "productViews"
    | "addToCart"
    | "searches"
    | "checkoutStarts"
    | "whatsappClicks"
    | "signups"
    | "logins"
    | "purchases",
    number
  >;
  previous: Record<string, number>;
  series: Array<{ date: string; pageViews: number; sessions: number }>;
  topPages: Array<{ label: string; count: number }>;
  topProducts: Array<{ label: string; count: number }>;
  topSearches: Array<{ label: string; count: number }>;
  topSources: Array<{ label: string; count: number }>;
  topReferrers: Array<{ label: string; count: number }>;
  funnel: Array<{ step: string; count: number }>;
};

const TRACKED = [
  "page_view",
  "product_view",
  "add_to_cart",
  "search",
  "checkout_start",
  "whatsapp_click",
  "signup",
  "login",
] as const;

export const getAnalyticsOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => daysSchema.parse(d ?? {}))
  .handler(async ({ context, data }): Promise<AnalyticsOverview> => {
    const db = await admin(context, "analytics:read");
    const days = data.days;
    const now = Date.now();
    const from = new Date(now - days * 86400000);
    const previousFrom = new Date(now - days * 2 * 86400000);

    const [eventsResult, ordersResult] = await Promise.all([
      db
        .from("analytics_events")
        .select(
          "created_at,event,session_id,page,entity_type,entity_id,metadata,utm_source,referrer",
        )
        .gte("created_at", previousFrom.toISOString())
        .order("created_at", { ascending: false })
        .limit(20000),
      db
        .from("orders")
        .select("created_at,payment_status,environment")
        .gte("created_at", previousFrom.toISOString())
        .eq("payment_status", "paid"),
    ]);
    if (eventsResult.error) throw new Error("Não foi possível carregar os eventos de Analytics.");
    if (ordersResult.error) throw new Error("Não foi possível carregar as compras do período.");

    const events = (eventsResult.data ?? []) as EventRow[];
    const purchases = (ordersResult.data ?? []).filter(
      (row) => (row.environment ?? "production") !== "sandbox",
    );
    const inCurrent = (value: string) => new Date(value) >= from;
    const current = events.filter((row) => inCurrent(row.created_at));
    const previous = events.filter((row) => !inCurrent(row.created_at));

    const countBy = (rows: EventRow[], event: string) =>
      rows.filter((row) => row.event === event).length;
    const sessionsOf = (rows: EventRow[]) =>
      new Set(rows.map((row) => row.session_id).filter(Boolean)).size;
    const purchasesIn = (rows: typeof purchases, currentPeriod: boolean) =>
      rows.filter((row) => inCurrent(row.created_at) === currentPeriod).length;

    const totals = {
      pageViews: countBy(current, "page_view"),
      sessions: sessionsOf(current),
      productViews: countBy(current, "product_view"),
      addToCart: countBy(current, "add_to_cart"),
      searches: countBy(current, "search"),
      checkoutStarts: countBy(current, "checkout_start"),
      whatsappClicks: countBy(current, "whatsapp_click"),
      signups: countBy(current, "signup"),
      logins: countBy(current, "login"),
      purchases: purchasesIn(purchases, true),
    };
    const previousTotals: Record<string, number> = {
      pageViews: countBy(previous, "page_view"),
      sessions: sessionsOf(previous),
      productViews: countBy(previous, "product_view"),
      addToCart: countBy(previous, "add_to_cart"),
      searches: countBy(previous, "search"),
      checkoutStarts: countBy(previous, "checkout_start"),
      whatsappClicks: countBy(previous, "whatsapp_click"),
      signups: countBy(previous, "signup"),
      logins: countBy(previous, "login"),
      purchases: purchasesIn(purchases, false),
    };

    const series: AnalyticsOverview["series"] = [];
    for (let index = days - 1; index >= 0; index -= 1) {
      const date = new Date(now - index * 86400000).toISOString().slice(0, 10);
      const rows = current.filter(
        (row) => dayKey(row.created_at) === date && row.event === "page_view",
      );
      series.push({
        date,
        pageViews: rows.length,
        sessions: new Set(rows.map((row) => row.session_id).filter(Boolean)).size,
      });
    }

    const productRows = top(
      current.filter((row) => row.event === "product_view"),
      (row) => row.entity_id,
    );
    const productIds = productRows
      .map((row) => Number(row.label))
      .filter((id) => Number.isInteger(id));
    const { data: productNames } = productIds.length
      ? await db.from("products").select("id,name").in("id", productIds)
      : { data: [] };
    const nameById = new Map((productNames ?? []).map((p) => [String(p.id), p.name as string]));

    return {
      rangeDays: days,
      totals,
      previous: previousTotals,
      series,
      topPages: top(
        current.filter((row) => row.event === "page_view"),
        (row) => row.page?.split("?")[0] ?? null,
      ),
      topProducts: productRows.map((row) => ({
        ...row,
        label: nameById.get(row.label) ?? `Produto #${row.label}`,
      })),
      topSearches: top(
        current.filter((row) => row.event === "search"),
        (row) =>
          typeof row.metadata?.["query"] === "string" ? (row.metadata["query"] as string) : null,
      ),
      topSources: top(current, (row) => row.utm_source),
      topReferrers: top(current, (row) => row.referrer),
      funnel: [
        { step: "Visitas", count: totals.pageViews },
        { step: "Produtos vistos", count: totals.productViews },
        { step: "Carrinho", count: totals.addToCart },
        { step: "Checkout", count: totals.checkoutStarts },
        { step: "Compras pagas", count: totals.purchases },
      ],
    };
  });

export const exportAnalyticsCsv = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => daysSchema.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "analytics:read");
    const from = new Date(Date.now() - data.days * 86400000).toISOString();
    const { data: rows, error } = await db
      .from("analytics_events")
      .select(
        "created_at,event,session_id,page,entity_type,entity_id,utm_source,utm_medium,utm_campaign,referrer",
      )
      .gte("created_at", from)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw new Error("Não foi possível exportar os eventos.");
    const header =
      "created_at,event,session_id,page,entity_type,entity_id,utm_source,utm_medium,utm_campaign,referrer";
    const lines = (rows ?? []).map((row) =>
      csvRow([
        row.created_at,
        row.event,
        row.session_id,
        row.page,
        row.entity_type,
        row.entity_id,
        row.utm_source,
        row.utm_medium,
        row.utm_campaign,
        row.referrer,
      ]),
    );
    return {
      filename: `franco-analytics-${data.days}d.csv`,
      csv: [header, ...lines].join("\n"),
      count: lines.length,
    };
  });

export { TRACKED };
