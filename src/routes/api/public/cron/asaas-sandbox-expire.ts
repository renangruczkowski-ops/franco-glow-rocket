import { createFileRoute } from "@tanstack/react-router";

/**
 * Rotina automática (pg_cron a cada minuto): vence PIX Asaas SANDBOX de pedidos de teste com prazo
 * esgotado. Exige autenticação gerenciada antes de qualquer consulta/limpeza.
 * Só aplica a situação real relida no Asaas (idempotente). Nunca toca produção.
 */
export const Route = createFileRoute("/api/public/cron/asaas-sandbox-expire")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const rejection = await authenticateCronRequest(request);
        if (rejection) return rejection;
        const { expireAsaasSandboxOrders } = await import("@/lib/asaas-sandbox.server");
        const out = await expireAsaasSandboxOrders(10);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.rpc("asaas_sbx_expiry_disarm_if_drained");
        return Response.json({
          ok: true,
          processed: out.length,
          results: out.map((o) => o.result),
        });
      },
    },
  },
});
