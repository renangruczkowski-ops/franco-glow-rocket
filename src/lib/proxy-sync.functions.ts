import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { readMutationGate } from "@/lib/proxybr-orders";

/** Atualiza status/validade/credenciais lendo GET /orders/{uuid}. Dono ou Admin (orders:read). Sem cobrança. */
export const syncProxySubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ subscriptionId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { data: own } = await context.supabase
      .from("proxy_subscriptions")
      .select("id,owner_id")
      .eq("id", data.subscriptionId)
      .maybeSingle();
    if (!own || own.owner_id !== context.userId) await admin(context, "orders:read");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: sub } = await supabaseAdmin
      .from("proxy_subscriptions")
      .select("id,owner_id,status,external_id,is_qa")
      .eq("id", data.subscriptionId)
      .maybeSingle();
    if (!sub) throw new Error("Assinatura não encontrada.");
    if (sub.is_qa) throw new Error("Este pedido de teste não consulta o fornecedor.");
    const { proxyBrFromEnv } = await import("@/lib/proxybr.server");
    const { syncSupplierLifecycle } = await import("@/lib/proxy-sync.server");
    return await syncSupplierLifecycle(supabaseAdmin, sub.id, async (uuid) =>
      (await proxyBrFromEnv()).getOrder(uuid),
    );
  });

/** Dry-run: mostra endpoint e corpo que seriam enviados. Nunca chama o fornecedor. Admin (orders:read). */
export const adminDryRunFulfillment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin(context, "orders:read");
    const { data: f } = await db
      .from("proxy_fulfillments" as never)
      .select("subscription_id,state,is_qa,supplier_order_uuid")
      .eq("id", data.id)
      .maybeSingle();
    const row = f as {
      subscription_id: string;
      state: string;
      is_qa: boolean;
      supplier_order_uuid: string | null;
    } | null;
    if (!row) throw new Error("Contratação não encontrada.");
    const { data: sub } = await db
      .from("proxy_subscriptions")
      .select("plan_id,plan_snapshot,purpose_code")
      .eq("id", row.subscription_id)
      .maybeSingle();
    const { data: plan } = sub?.plan_id
      ? await db.from("proxy_plans").select("supplier_slug").eq("id", sub.plan_id).maybeSingle()
      : { data: null };
    const snap = (sub?.plan_snapshot ?? {}) as {
      product_kind?: string;
      config?: Record<string, unknown>;
    };
    const { asKind } = await import("@/lib/proxy-pricing");
    const { buildOrderBody, orderInputFromConfig } = await import("@/lib/proxybr-orders");
    const { data: cat } = plan?.supplier_slug
      ? await db
          .from("proxy_supplier_catalog" as never)
          .select("cost_cents")
          .eq("slug", plan.supplier_slug)
          .maybeSingle()
      : { data: null };
    let body: Record<string, string | number> | null = null;
    let problem: string | null = null;
    try {
      if (!plan?.supplier_slug) throw new Error("Plano sem vínculo com o fornecedor.");
      body = buildOrderBody(
        orderInputFromConfig(
          asKind(snap.product_kind),
          plan.supplier_slug,
          snap.config ?? {},
          sub?.purpose_code ?? null,
        ),
      );
    } catch (e) {
      problem = (e as Error).message;
    }
    const gate = readMutationGate(process.env).enabled;
    const blocks: string[] = [];
    if (row.is_qa) blocks.push("Pedido de teste: nunca é enviado ao fornecedor.");
    if (row.supplier_order_uuid) blocks.push("Já existe compra no fornecedor: não compra de novo.");
    if (!gate) blocks.push("Compra no fornecedor desligada no servidor.");
    if (row.state !== "purchase_authorized")
      blocks.push("Pagamento ainda não autorizado para compra.");
    return {
      endpoint: "POST https://portal.proxybr.com.br/api/v1/orders",
      body,
      problem,
      supplier_cost_cents: ((cat as { cost_cents: number | null } | null)?.cost_cents ?? null) as
        number | null,
      would_send: blocks.length === 0 && !problem,
      blocks,
    };
  });
