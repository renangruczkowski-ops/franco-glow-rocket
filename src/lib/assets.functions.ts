import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { customerProductName } from "@/lib/product-display";
import { unitIdentity } from "@/lib/delivery-replacement";
import { courtesyOf } from "@/lib/courtesy";

export type AssetCategory = "bm" | "perfil" | "google" | "tiktok" | "proxy" | "outros";

export type AssetRow = {
  key: string;
  category: AssetCategory;
  name: string;
  ref: string; // identificador público (nº do pedido ou código da proxy)
  status: "delivered" | "pending" | "active" | "expired" | "other";
  statusLabel: string;
  acquiredAt: string;
  orderId?: string;
  orderNumber?: number;
  deliveryId?: string;
  hasData?: boolean;
  unitIndex?: number;
  expiredUnit?: boolean;
  /** Troca de BM: data da reposição e, na BM nova, o nome da BM que ela substitui. */
  replacedAt?: string | null | undefined;
  replacesName?: string | undefined;
  isTest: boolean;
  /** Pedido de brinde da equipe: motivo exibido ao cliente. */
  giftReason?: string | undefined;
  // proxy
  subscriptionId?: string;
  proxyKind?: string;
  location?: string;
  protocol?: string;
  cycleEnd?: string | null;
  testable?: boolean;
  renewable?: boolean;
  cycleDays?: number;
};

function classify(name: string, platform: string, category: string): AssetCategory {
  const t = `${name} ${platform} ${category}`.toLowerCase();
  if (/tiktok/.test(t)) return "tiktok";
  if (/google/.test(t)) return "google";
  if (/\bbms?\b|business manager/.test(t)) return "bm";
  if (/perfil|profile|facebook|instagram/.test(t)) return "perfil";
  if (/proxy/.test(t)) return "proxy";
  return "outros";
}

/** Ativos do cliente logado: itens entregues dos pedidos + proxies. Nunca envia dados sensíveis. */
export const listMyAssets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const uid = context.userId;
    const { data: orders, error: oErr } = await db
      .from("orders")
      .select("id,order_number,created_at,paid_at,environment,benefit_snapshot")
      .eq("user_id", uid)
      .limit(1000);
    if (oErr) throw new Error("Não foi possível carregar seus ativos.");
    const orderIds = (orders ?? []).map((o) => o.id);
    const { data: items } = orderIds.length
      ? await db
          .from("order_items")
          .select("id,order_id,product_id,product_name")
          .in("order_id", orderIds)
      : {
          data: [] as {
            id: string;
            order_id: string;
            product_id: number | null;
            product_name: string;
          }[],
        };
    const itemIds = (items ?? []).map((i) => i.id);
    const productIds = [
      ...new Set((items ?? []).map((i) => i.product_id).filter((v): v is number => v != null)),
    ];
    const [{ data: dels }, { data: prods }] = await Promise.all([
      itemIds.length
        ? db
            .from("order_item_deliveries")
            .select("id,order_item_id,status,delivered_at,created_at")
            .in("order_item_id", itemIds)
        : Promise.resolve({ data: [] as never[] }),
      productIds.length
        ? db.from("products").select("id,platform,category").in("id", productIds)
        : Promise.resolve({ data: [] as never[] }),
    ]);
    const { readOrderDeliveries } = await import("@/lib/order-delivery.server");
    const checks = await Promise.all((orders ?? []).map((o) => readOrderDeliveries(o.id, uid)));
    const readyIds = new Set(
      checks.flatMap((check) =>
        check.items.filter((i) => i.status === "delivered").map((i) => i.id),
      ),
    );
    const rows: AssetRow[] = [];
    for (const d of (dels ?? []) as {
      id: string;
      order_item_id: string;
      status: string;
      delivered_at: string | null;
      created_at: string;
    }[]) {
      const it = items?.find((i) => i.id === d.order_item_id);
      if (!it) continue;
      const o = orders?.find((x) => x.id === it.order_id);
      if (!o) continue;
      const p = (
        prods as { id: number; platform: string | null; category: string | null }[] | null
      )?.find((x) => x.id === it.product_id);
      const delivered = readyIds.has(d.id);
      const repair = checks.flatMap((c) => c.items).find((i) => i.id === d.id)?.replacement;
      if (delivered && repair) {
        // Ordem fixa: reposições (data da troca) primeiro, depois as que continuam válidas e, por último, as substituídas.
        const at = repair.replacedAt ?? d.delivered_at ?? o.created_at;
        const base = {
          category: "bm" as const,
          orderId: o.id,
          orderNumber: o.order_number,
          isTest: o.environment === "sandbox",
          replacedAt: repair.replacedAt,
        };
        const unitRow = (unit: (typeof repair.units)[number]) => {
          const who = unitIdentity(unit.value);
          const isNew = unit.status === "replacement";
          return {
            ...base,
            key: `${unit.status}:${d.id}:${unit.index}`,
            name: who.name ?? (isNew ? "BM de reposição" : customerProductName(it.product_name)),
            ref: who.id ?? `Pedido #${o.order_number}`,
            status: "delivered" as const,
            statusLabel: isNew ? "Reposição" : "Entregue",
            acquiredAt: isNew ? at : (d.delivered_at ?? o.created_at),
            deliveryId: d.id,
            unitIndex: unit.index,
            hasData: true,
            replacesName: isNew ? unit.replaces?.name : undefined,
          };
        };
        for (const unit of repair.units.filter((u) => u.status === "replacement"))
          rows.push(unitRow(unit));
        for (const unit of repair.units.filter((u) => u.status === "original"))
          rows.push(unitRow(unit));
        for (const old of repair.expired)
          rows.push({
            ...base,
            key: `expired:${d.id}:${old.id}`,
            name: old.name,
            ref: old.id,
            status: "expired",
            statusLabel: old.label,
            acquiredAt: d.delivered_at ?? o.created_at,
            hasData: false,
            expiredUnit: true,
          });
        continue;
      }
      const gift = courtesyOf(o.benefit_snapshot);
      rows.push({
        key: `d:${d.id}`,
        category: classify(it.product_name, p?.platform ?? "", p?.category ?? ""),
        name: customerProductName(it.product_name),
        ref: `Pedido #${o.order_number}`,
        status: delivered ? "delivered" : "pending",
        statusLabel: delivered ? (gift ? "Brinde entregue" : "Entregue") : "Aguardando entrega",
        giftReason: gift?.reason,
        acquiredAt: d.delivered_at ?? o.paid_at ?? o.created_at,
        orderId: o.id,
        orderNumber: o.order_number,
        deliveryId: d.id,
        hasData: delivered,
        isTest: o.environment === "sandbox",
      });
    }
    const { data: subs } = await context.supabase
      .from("proxy_subscriptions")
      .select(
        "id,number,plan_snapshot,location,protocol,status,cycle_end,cycle_days,is_qa,created_at,external_id",
      )
      .eq("owner_id", uid)
      .limit(500);
    const kindLabel: Record<string, string> = {
      ipv6: "Proxy IPv6",
      ipv4: "Proxy IPv4",
      isp: "Proxy ISP",
      residential: "Proxy Residencial",
      datacenter: "Proxy IPv6",
    };
    const statusLabel: Record<string, string> = {
      active: "Ativa",
      expired: "Vencida",
      cancelled: "Cancelada",
      awaiting_payment: "Aguardando pagamento",
      provisioning: "Em preparação",
      suspended: "Suspensa",
      failed: "Falhou",
    };
    for (const s of subs ?? []) {
      const kind = String(
        (s.plan_snapshot as { product_kind?: string } | null)?.product_kind ?? "",
      );
      rows.push({
        key: `p:${s.id}`,
        category: "proxy",
        name:
          (s.plan_snapshot as { public_name?: string } | null)?.public_name ??
          kindLabel[kind] ??
          "Proxy",
        cycleDays: (s as { cycle_days?: number }).cycle_days ?? 30,
        ref: `PX-${String(s.number).padStart(6, "0")}`,
        status:
          s.status === "active" || s.status === "renewal_window"
            ? "active"
            : s.status === "expired"
              ? "expired"
              : "other",
        statusLabel: statusLabel[s.status] ?? s.status,
        acquiredAt: s.created_at,
        subscriptionId: s.id,
        proxyKind: kind,
        location: s.location ?? undefined,
        protocol: s.protocol ?? undefined,
        cycleEnd: s.cycle_end,
        isTest: Boolean(s.is_qa),
        renewable: ["active", "renewal_window", "expired"].includes(s.status) && !s.is_qa,
        testable:
          s.status === "active" && Boolean(s.external_id) && !s.is_qa && kind !== "residential",
      });
    }
    rows.sort((a, b) => b.acquiredAt.localeCompare(a.acquiredAt));
    return rows;
  });

/** Dados entregues de um ativo — só se o pedido for do cliente logado. */
export const revealMyAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        deliveryId: z.string().uuid(),
        unitIndex: z.number().int().min(0).max(999).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: del } = await db
      .from("order_item_deliveries")
      .select("id,status,secure_payload,order_item_id")
      .eq("id", data.deliveryId)
      .maybeSingle();
    if (!del || del.status !== "delivered") return { allowed: false as const, value: null };
    const { data: it } = await db
      .from("order_items")
      .select("order_id")
      .eq("id", del.order_item_id)
      .maybeSingle();
    const { data: o } = it
      ? await db.from("orders").select("user_id").eq("id", it.order_id).maybeSingle()
      : { data: null };
    if (!it || !o || o.user_id !== context.userId) return { allowed: false as const, value: null };
    // The shared owner-authorized reader also validates content, quantity and environment.
    const { readOrderDeliveries } = await import("@/lib/order-delivery.server");
    const result = await readOrderDeliveries(it.order_id, context.userId);
    const item = result.items.find((item) => item.id === del.id);
    return {
      allowed: result.allowed,
      value:
        data.unitIndex === undefined
          ? (item?.value ?? null)
          : (item?.units?.[data.unitIndex] ?? null),
    };
  });

export type ReplacementEntry = {
  key: string;
  stage: "pending" | "in_progress" | "done";
  title: string;
  detail: string;
  at: string;
  orderNumber?: number;
  ticketNumber?: number;
};

/** Painel de reposições do cliente logado: trocas concluídas + pedidos de troca no suporte. Só leitura. */
export const listMyReplacements = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ReplacementEntry[]> => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { isReplacementRequest, ticketStage } = await import("@/lib/replacement-status");
    const uid = context.userId;
    const [{ data: orders, error: oErr }, { data: tickets, error: tErr }] = await Promise.all([
      db.from("orders").select("id,order_number").eq("user_id", uid).limit(1000),
      context.supabase
        .from("support_tickets")
        .select(
          "id,ticket_number,subject,category,status,created_at,updated_at,last_reply_at,closed_at",
        )
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    if (oErr || tErr) throw new Error("Não foi possível carregar suas reposições.");
    const { readOrderDeliveries } = await import("@/lib/order-delivery.server");
    const checks = await Promise.all(
      (orders ?? []).map(async (o) => ({ o, check: await readOrderDeliveries(o.id, uid) })),
    );
    const out: ReplacementEntry[] = [];
    for (const { o, check } of checks) {
      for (const item of check.items) {
        const r = item.replacement;
        if (!r) continue;
        const swaps = r.units
          .filter((u) => u.status === "replacement")
          .map((u) => {
            const who = unitIdentity(u.value);
            return `${who.name ?? who.id ?? "BM nova"}${u.replaces ? ` no lugar de ${u.replaces.name}` : ""}`;
          });
        out.push({
          key: `done:${item.id}`,
          stage: "done",
          title: `Reposição do pedido #${o.order_number} · ${r.expired.length} ${r.expired.length === 1 ? "BM trocada" : "BMS trocadas"}`,
          detail: swaps.join(" · ") || item.productName,
          at: r.replacedAt ?? item.deliveredAt ?? new Date().toISOString(),
          orderNumber: o.order_number,
        });
      }
    }
    for (const t of tickets ?? []) {
      if (!isReplacementRequest(t)) continue;
      const stage = ticketStage(t.status);
      if (!stage) continue;
      const at =
        stage === "done"
          ? (t.closed_at ?? t.updated_at)
          : stage === "in_progress"
            ? (t.last_reply_at ?? t.updated_at)
            : t.created_at;
      out.push({
        key: `ticket:${t.id}`,
        stage,
        title: `Chamado #${t.ticket_number} · ${t.subject}`,
        detail:
          stage === "pending"
            ? "Pedido de troca recebido pelo atendimento"
            : stage === "in_progress"
              ? "Atendimento analisando a troca"
              : "Atendimento encerrado",
        at,
        ticketNumber: t.ticket_number,
      });
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  });
