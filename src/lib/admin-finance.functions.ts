import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { readAllPages } from "@/lib/paged-read";

type Db = Awaited<ReturnType<typeof admin>>;

/**
 * Cálculo único do Financeiro/Fidelidade, reutilizado pelo Painel do Admin.
 * Receita, estornos, descontos, cupons, carteira, pontos e série diária vêm da função
 * finance_summary_service no banco (sem teto de linhas e com as mesmas regras de
 * finance-metrics/real-data.server: produção, confirmado, não cancelado, sem marcas de
 * teste e sem contas de teste/equipe). Qualquer falha vira erro — nunca zero.
 */
async function computeFinance(db: Db, days: number) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const [summary, tiers, benefits, milestones] = await Promise.all([
    db.rpc("finance_summary_service", { p_since: since }),
    db.from("benefit_tiers").select("id", { count: "exact", head: true }).eq("active", true),
    db.from("tier_benefits").select("id", { count: "exact", head: true }).eq("active", true),
    db.from("benefit_milestones").select("id", { count: "exact", head: true }).eq("active", true),
  ]);
  if (summary.error || !summary.data || tiers.error || benefits.error || milestones.error) {
    throw new Error("Não foi possível carregar os dados financeiros.");
  }
  const s = summary.data as {
    revenueCents: number;
    refundCents: number;
    discountCents: number;
    paidOrders: number;
    walletRealCents: number;
    walletPromoCents: number;
    pointsOutstanding: number;
    pointsInPeriod: number;
    couponRedemptions: number;
    series: Array<{ day: string; cents: number }>;
  };
  return {
    days,
    revenueCents: s.revenueCents,
    refundCents: s.refundCents,
    discountCents: s.discountCents,
    paidOrders: s.paidOrders,
    averageTicketCents: s.paidOrders ? Math.round(s.revenueCents / s.paidOrders) : 0,
    couponRedemptions: s.couponRedemptions,
    walletRealCents: s.walletRealCents,
    walletPromoCents: s.walletPromoCents,
    pointsOutstanding: s.pointsOutstanding,
    pointsInPeriod: s.pointsInPeriod,
    activeTiers: tiers.count ?? 0,
    activeBenefits: benefits.count ?? 0,
    activeMilestones: milestones.count ?? 0,
    series: (s.series ?? []).map(({ day, cents }) => ({ day, valor: cents / 100 })),
  };
}

/** Painel financeiro real: só considera pedidos reais de produção com pagamento confirmado. */
export const getFinanceOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ days: z.number().int().min(1).max(365).default(30) }).parse(d ?? {}),
  )
  .handler(async ({ context, data }) =>
    computeFinance(await admin(context, "finance:read"), data.days),
  );

/** Resumo financeiro do Painel: sem permissão financeira devolve allowed=false (sem expor valores). */
export const getDashboardFinance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30) })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    let db: Db;
    try {
      db = await admin(context, "finance:read", { silent: true });
    } catch {
      return { allowed: false as const };
    }
    return { allowed: true as const, ...(await computeFinance(db, data.days)) };
  });

/** Exporta os lançamentos da carteira para conferência contábil. */
export const exportWalletCsv = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "finance:read");
    // Em blocos de 1.000 até o fim; qualquer falha cancela a exportação inteira (nunca arquivo parcial).
    const rows = await readAllPages(
      (from, to) =>
        db
          .from("wallet_ledger")
          .select(
            "created_at,entry_type,real_amount_cents,promo_amount_cents,description,environment",
          )
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to),
      "Não foi possível exportar a carteira.",
    );
    const header = "data,tipo,valor_real,valor_promocional,descricao,ambiente";
    const lines = (rows ?? []).map((r) =>
      [
        r.created_at,
        r.entry_type,
        ((r.real_amount_cents ?? 0) / 100).toFixed(2),
        ((r.promo_amount_cents ?? 0) / 100).toFixed(2),
        r.description ?? "",
        r.environment ?? "production",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "finance.wallet.export",
      entity_type: "wallet",
      entity_id: null,
      before_data: null as never,
      after_data: { rows: lines.length } as never,
      reason: null,
    });
    return { csv: [header, ...lines].join("\n"), rows: lines.length };
  });
