import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

type Db = Awaited<ReturnType<typeof admin>>;

async function audit(
  db: Db,
  actor: string,
  action: string,
  entityType: string,
  entityId: string | null,
  after: unknown,
  reason?: string,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: entityType,
    entity_id: entityId,
    before_data: null as never,
    after_data: after as never,
    reason: reason ?? null,
  });
}

/* ---------------- Integrações ---------------- */

export const listIntegrations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "integrations:read");
    const [integrations, logs, webhooks] = await Promise.all([
      db
        .from("api_integrations")
        .select(
          "id,provider,display_name,status,secret_alias,environment,markup_basis_points,timeout_ms,rate_limit_per_minute,notes,last_checked_at,last_error",
        )
        .order("display_name"),
      db
        .from("integration_logs")
        .select("id,provider,operation,outcome,duration_ms,message,environment,created_at")
        .order("created_at", { ascending: false })
        .limit(50),
      db
        .from("payment_webhook_events")
        .select("id,provider,event_id,status,error_message,received_at,processed_at")
        .order("received_at", { ascending: false })
        .limit(25),
    ]);
    return {
      integrations: integrations.data ?? [],
      logs: logs.data ?? [],
      webhooks: webhooks.data ?? [],
    };
  });

/** Só salva metadados operacionais. Chaves e segredos ficam fora do banco, guardados no servidor. */
export const saveIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        provider: z.string().trim().min(2).max(60),
        displayName: z.string().trim().min(2).max(120),
        status: z.enum(["not_configured", "configured", "active", "paused", "error"]),
        environment: z.enum(["production", "sandbox"]),
        secretAlias: z.string().trim().max(120).optional(),
        markupBasisPoints: z.number().int().min(0).max(100000).default(0),
        timeoutMs: z.number().int().min(1000).max(120000).default(15000),
        rateLimitPerMinute: z.number().int().min(1).max(10000).default(60),
        notes: z.string().trim().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "integrations:write");
    const row = {
      provider: data.provider,
      display_name: data.displayName,
      status: data.status,
      environment: data.environment,
      secret_alias: data.secretAlias ?? null,
      markup_basis_points: data.markupBasisPoints,
      timeout_ms: data.timeoutMs,
      rate_limit_per_minute: data.rateLimitPerMinute,
      notes: data.notes ?? null,
    };
    const result = data.id
      ? await db.from("api_integrations").update(row).eq("id", data.id)
      : await db.from("api_integrations").insert(row);
    if (result.error) throw new Error(result.error.message);
    await audit(db, context.userId, "integration.save", "integration", data.id ?? null, row);
    return { ok: true };
  });

/* ---------------- Fornecedores ---------------- */

export const listSupplierApplications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "suppliers:review");
    const { data: applications } = await db
      .from("supplier_applications")
      .select("id,user_id,cnpj,legal_name,status,review_note,submitted_at,reviewed_at")
      .order("submitted_at", { ascending: false })
      .limit(200);
    const userIds = [...new Set((applications ?? []).map((a) => a.user_id))];
    const { data: profiles } = userIds.length
      ? await db
          .from("profiles")
          .select("user_id,username,display_name,email")
          .in("user_id", userIds)
      : {
          data: [] as Array<{
            user_id: string;
            username: string | null;
            display_name: string | null;
            email: string | null;
          }>,
        };
    const map = new Map((profiles ?? []).map((p) => [p.user_id, p]));
    const { data: suppliers } = await db
      .from("suppliers")
      .select("id,legal_name,cnpj,status,contact_name,contact_phone,notes")
      .order("legal_name");
    return {
      applications: (applications ?? []).map((a) => {
        const profile = map.get(a.user_id);
        return {
          ...a,
          customer: profile?.display_name || profile?.username || "Cliente",
          customerEmail: profile?.email ?? "",
        };
      }),
      suppliers: suppliers ?? [],
    };
  });

export const reviewSupplierApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        decision: z.enum(["approved", "rejected", "pending"]),
        note: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "suppliers:review");
    const { data: application } = await db
      .from("supplier_applications")
      .select("id,user_id,legal_name,cnpj,status")
      .eq("id", data.id)
      .maybeSingle();
    if (!application) throw new Error("Solicitação não encontrada.");

    const { error } = await db
      .from("supplier_applications")
      .update({
        status: data.decision,
        review_note: data.note ?? null,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);

    if (data.decision === "approved") {
      const { data: existing } = await db
        .from("suppliers")
        .select("id")
        .eq("cnpj", application.cnpj)
        .maybeSingle();
      if (!existing) {
        await db
          .from("suppliers")
          .insert({ legal_name: application.legal_name, cnpj: application.cnpj, status: "active" });
      }
    }
    await db.from("notifications").insert({
      user_id: application.user_id,
      title:
        data.decision === "approved"
          ? "Cadastro de fornecedor aprovado"
          : data.decision === "rejected"
            ? "Cadastro de fornecedor recusado"
            : "Cadastro de fornecedor em análise",
      body: data.note ?? "Atualizamos a situação do seu cadastro de fornecedor.",
      kind: "supplier",
      link: "/dashboard/fornecedor",
    });
    await audit(
      db,
      context.userId,
      "supplier.review",
      "supplier_application",
      data.id,
      { decision: data.decision },
      data.note,
    );
    return { ok: true };
  });
