import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

type Ctx = { userId: string; claims: Record<string, unknown> };

/** Ações que mexem em dinheiro exigem sempre a verificação em duas etapas, mesmo com o resto do Admin liberado. */
function requireMfa(context: Ctx) {
  if (context.claims["aal"] !== "aal2")
    throw new Error(
      "Confirme o código do autenticador (2 etapas) para liberar saldo. Ative em Área do cliente → Segurança e entre de novo.",
    );
}

const ERRORS: Record<string, string> = {
  NOT_APPROVER: "Seu usuário não está na lista de aprovadores de saldo.",
  FORBIDDEN: "Sem permissão financeira.",
  NOT_AWAITING_REVIEW:
    "Esta recarga não está aguardando análise (o banco ainda não confirmou ou já foi analisada).",
  ENVIRONMENT_NOT_ALLOWED: "Você não pode aprovar recargas deste ambiente.",
  SELF_APPROVAL: "Você não pode aprovar a própria recarga.",
  ACCOUNT_FROZEN: "A conta do cliente está travada. Resolva o alerta antes.",
  DAILY_LIMIT: "Limite diário de liberação deste aprovador atingido.",
  SECOND_APPROVER_REQUIRED: "Valor alto: precisa de um segundo aprovador diferente.",
  SECOND_APPROVER_MUST_BE_SUPER_ADMIN: "O segundo aprovador precisa ser Super Admin.",
  REASON_REQUIRED: "Informe o motivo.",
};
const friendly = (message: string) =>
  ERRORS[Object.keys(ERRORS).find((k) => message.includes(k)) ?? ""] ??
  "Não foi possível concluir a ação.";

export const listPendingTopups = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "finance:read");
    const { data, error } = await db
      .from("wallet_topups")
      .select(
        "id,user_id,amount_cents,received_cents,status,environment,provider_payment_id,provider_confirmed_at,first_approver,first_approved_at,review_note,reviewed_at,created_at",
      )
      .in("status", ["awaiting_review", "confirmed", "rejected"])
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Não foi possível carregar as recargas.");
    const ids = [...new Set((data ?? []).map((t) => t.user_id))];
    const { data: profiles } = ids.length
      ? await db.from("profiles").select("user_id,email,username,account_status").in("user_id", ids)
      : { data: [] };
    const byId = new Map((profiles ?? []).map((p) => [p.user_id, p]));
    const { data: approver } = await db
      .from("finance_approvers")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    return {
      isApprover: Boolean(approver),
      mfaOk: context.claims["aal"] === "aal2",
      topups: (data ?? []).map((t) => ({
        ...t,
        email: byId.get(t.user_id)?.email ?? null,
        accountStatus: byId.get(t.user_id)?.account_status ?? null,
      })),
    };
  });

export const reviewTopup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        topupId: z.string().uuid(),
        decision: z.enum(["approve", "reject"]),
        note: z.string().max(500).default(""),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    requireMfa(context);
    const db = await admin(context, "finance:write");
    const log = async (outcome: string) =>
      db.from("security_events").insert({
        user_id: context.userId,
        kind: `wallet.topup.${data.decision}`,
        severity: "info",
        ip: await requestIp(),
        description: `Recarga ${data.decision === "approve" ? "aprovada" : "recusada"} — ${outcome}`,
        metadata: { outcome, environment: "production", request_id: data.topupId },
      } as never);
    if (data.decision === "approve") {
      const { data: result, error } = await db.rpc("approve_wallet_topup_service", {
        _actor: context.userId,
        _topup_id: data.topupId,
        _note: data.note || "Aprovado após conferência",
      });
      await log(error ? "refused" : "success");
      if (error) throw new Error(friendly(error.message));
      return { result: result as string };
    }
    const { error } = await db.rpc("reject_wallet_topup_service", {
      _actor: context.userId,
      _topup_id: data.topupId,
      _note: data.note,
    });
    await log(error ? "refused" : "success");
    if (error) throw new Error(friendly(error.message));
    return { result: "rejected" };
  });

export const listSecurityAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "security:read");
    const { data, error } = await db
      .from("security_alerts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Não foi possível carregar os alertas.");
    const ids = [...new Set((data ?? []).map((a) => a.user_id).filter(Boolean))] as string[];
    const { data: profiles } = ids.length
      ? await db.from("profiles").select("user_id,email,account_status").in("user_id", ids)
      : { data: [] };
    const byId = new Map((profiles ?? []).map((p) => [p.user_id, p]));
    return (data ?? []).map((a) => ({
      ...a,
      email: a.user_id ? (byId.get(a.user_id)?.email ?? null) : null,
      accountStatus: a.user_id ? (byId.get(a.user_id)?.account_status ?? null) : null,
    }));
  });

export const resolveSecurityAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        alertId: z.string().uuid(),
        unfreeze: z.boolean(),
        note: z.string().min(5).max(500),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    requireMfa(context);
    const db = await admin(context, "security:write");
    const { data: alert } = await db
      .from("security_alerts")
      .select("id,user_id,status")
      .eq("id", data.alertId)
      .maybeSingle();
    if (!alert || alert.status !== "open")
      throw new Error("Alerta não encontrado ou já resolvido.");
    await db
      .from("security_alerts")
      .update({
        status: "resolved",
        resolved_by: context.userId,
        resolved_at: new Date().toISOString(),
        resolution_note: data.note,
      })
      .eq("id", alert.id);
    if (data.unfreeze && alert.user_id) {
      await db
        .from("profiles")
        .update({ account_status: "active", blocked_at: null, blocked_reason: null })
        .eq("user_id", alert.user_id);
    }
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: data.unfreeze ? "security.alert.resolve_unfreeze" : "security.alert.resolve",
      entity_type: "security_alert",
      entity_id: alert.id,
      reason: data.note,
    });
    return { ok: true };
  });

/** Robô de ataque: tenta as fraudes conhecidas (tudo é desfeito) e a IA explica o resultado. */
export const runAttackSuite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "security:read");
    const { error: recErr, data: mismatches } = await db.rpc("wallet_reconcile_service");
    if (recErr) throw new Error("Falha na conferência de saldos.");
    const { data, error } = await db.rpc("run_wallet_attack_suite_service");
    if (error) throw new Error("Não foi possível rodar o teste de ataque.");
    const results = data as { attack: string; blocked: boolean; detail: string }[];
    let report: string | null = null;
    try {
      const { streamResponseText } = await import("@/lib/ai-gateway.server");
      report = await streamResponseText(
        {
          instructions:
            "Você é um analista de segurança. Escreva em português simples, para um dono de loja não técnico, no máximo 8 linhas: resumo do teste, o que falhou (se algo) e 3 recomendações práticas contra fraude de saldo. Não invente resultados.",
          input: JSON.stringify({ conferencia_saldos_divergentes: mismatches, ataques: results }),
        },
        "Relatório de segurança",
      );
    } catch (e) {
      report = e instanceof Error ? e.message : null;
    }
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "security.attack_suite",
      entity_type: "security",
      entity_id: null,
      after_data: {
        blocked: results.filter((r) => r.blocked).length,
        total: results.length,
      } as never,
    });
    return { results, mismatches: Number(mismatches ?? 0), report };
  });
