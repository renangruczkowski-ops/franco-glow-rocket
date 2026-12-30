import { createFileRoute } from "@tanstack/react-router";

/**
 * Rotina automática autenticada a cada minuto (estoque independe de PIX pendente):
 * aplica a situação real relida no Asaas aos pedidos com prazo vencido (idempotente, sem entrada do chamador).
 */
export const Route = createFileRoute("/api/public/cron/asaas-expire")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const rejection = await authenticateCronRequest(request);
        if (rejection) return rejection;
        // GET-only stock refresh is independent of payment/recovery failures.
        // Report only fixed statuses/counts; never provider bodies or credentials.
        let supplierStock:
          | Awaited<ReturnType<(typeof import("@/lib/clonezin.server"))["syncAllSupplierStock"]>>
          | { status: "failed" };
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { syncAllSupplierStock } = await import("@/lib/clonezin.server");
          supplierStock = await syncAllSupplierStock(supabaseAdmin);
        } catch {
          supplierStock = { status: "failed" };
        }
        console.info("supplier-stock-sync", JSON.stringify(supplierStock));
        // Proxy: mantém os detalhes do fornecedor frescos (GET-only) para os planos não sumirem da vitrine.
        let proxyCatalog: unknown = "ok";
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          proxyCatalog = await (
            await import("@/lib/proxy-catalog-refresh.server")
          ).refreshDueProxyPlanDetails(supabaseAdmin);
        } catch {
          proxyCatalog = "erro";
        }
        console.info("proxy-catalog-refresh", JSON.stringify(proxyCatalog));
        // Proxy: lê o saldo do fornecedor (GET-only, no máximo a cada 30 min) e avisa os Super Admins se estiver baixo.
        let proxyBalance: unknown = "ok";
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          proxyBalance = await (
            await import("@/lib/proxy-balance-alert.server")
          ).checkProxySupplierBalance(supabaseAdmin);
        } catch {
          proxyBalance = "erro";
        }
        console.info("proxy-balance-alert", JSON.stringify(proxyBalance));
        // Links de BM: aviso diário às 9h (25+ dias) e anotação "Vendido" na planilha da dona. Só avisa/anota.
        let inviteLinks: unknown = "ok";
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          inviteLinks = await (
            await import("@/lib/invite-link-age-alert.server")
          ).checkInviteLinkAges(supabaseAdmin);
        } catch {
          inviteLinks = "erro";
        }
        console.info("invite-link-age", JSON.stringify(inviteLinks));
        let ownerSheet: unknown = "ok";
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          ownerSheet = await (
            await import("@/lib/sheet-stock-sync.server")
          ).syncSoldToOwnerSheet(supabaseAdmin);
        } catch {
          ownerSheet = "erro";
        }
        console.info("owner-sheet-sync", JSON.stringify(ownerSheet));
        // Notion: use the existing authenticated minute callback, running at most every 30 minutes.
        // Disabled by default; clone stock remains in staging until explicitly approved.
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { pollNotionIfDue } = await import("@/lib/notion-poll.server");
          const notion = await pollNotionIfDue(supabaseAdmin);
          if (notion.status !== "disabled" && notion.status !== "not_due")
            console.info("notion-poll", notion.status);
        } catch {
          console.warn("notion-poll", "failed");
        }
        // Sandbox shares the existing authenticated minute callback; no new polling job.
        let sandbox = "ok";
        try {
          const { expireAsaasSandboxOrders } = await import("@/lib/asaas-sandbox.server");
          await expireAsaasSandboxOrders(10);
        } catch {
          sandbox = "erro";
        }
        // Proxy: vencimento automático só para pedidos criados após o corte (antigos aguardam limpeza autorizada).
        const { PROXY_EXPIRY_CUTOFF } = await import("@/lib/proxy-expiry");
        const proxy: { noPix?: unknown; sicoob?: string; asaas?: string } = {};
        try {
          proxy.noPix = (
            await (await import("@/lib/proxy-expiry.server")).cancelStaleNoPixProxyOrders()
          ).length;
        } catch {
          proxy.noPix = "erro";
        }
        try {
          await (
            await import("@/lib/sicoob.server")
          ).releaseExpiredProxyPix(5, PROXY_EXPIRY_CUTOFF);
          proxy.sicoob = "ok";
        } catch {
          proxy.sicoob = "erro";
        }
        try {
          const { supabaseAdmin: sdb } = await import("@/integrations/supabase/client.server");
          const cz = await import("@/lib/clonezin.server");
          await cz.recoverAllSupplierPurchases(sdb);
          await cz.fulfillPaidSupplierOrders(sdb);
        } catch {
          /* recuperação: tenta no próximo minuto, sem bloquear estoque */
        }
        // Delivery notice by e-mail: one dispatch per order, marked in order_events so it never repeats.
        let deliveryEmail = "ok";
        try {
          const { sendPendingDeliveryEmails } = await import("@/lib/order-delivery-email.server");
          const r = await sendPendingDeliveryEmails();
          deliveryEmail = `enviados:${r.sent},pulados:${r.skipped}`;
        } catch {
          deliveryEmail = "erro";
        }
        console.info("delivery-email", deliveryEmail);
        // Configuration is prepared while production remains off; no provider calls before activation.
        if (
          process.env["ASAAS_CHARGES_ENABLED"] !== "true" ||
          process.env["ASAAS_ENVIRONMENT"] !== "production"
        )
          return Response.json({
            ok: true,
            disabled: true,
            proxy,
            sandbox,
            supplierStock,
            deliveryEmail,
          });
        try {
          await (
            await import("@/lib/asaas-proxy.server")
          ).releaseExpiredAsaasProxyPix(5, PROXY_EXPIRY_CUTOFF);
          proxy.asaas = "ok";
        } catch {
          proxy.asaas = "erro";
        }
        const { reconcileAsaasProductionOrders } = await import("@/lib/asaas-production.server");
        const out = await reconcileAsaasProductionOrders(4);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const drained = await supabaseAdmin.rpc("asaas_prd_expiry_disarm_if_drained");
        if (drained.error) return new Response("Retry", { status: 503 });
        return Response.json({
          ok: true,
          processed: out.length,
          results: out.map((o) => o.result),
          supplierStock,
          deliveryEmail,
        });
      },
    },
  },
});
