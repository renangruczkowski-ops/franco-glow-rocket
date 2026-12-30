import { createFileRoute } from "@tanstack/react-router";
import { createHash, timingSafeEqual } from "crypto";
import { z } from "zod";

/**
 * Aviso automático do Asaas. Verifica o token (cabeçalho asaas-access-token = ASAAS_WEBHOOK_TOKEN),
 * registra o evento de forma idempotente e relê o pagamento na API antes de mudar qualquer pedido.
 */
const schema = z.object({
  id: z.string().min(1).max(120),
  event: z.string().min(1).max(80),
  payment: z.object({ id: z.string().min(1).max(80) }).optional(),
});

function sameToken(a: string | null, b: string) {
  if (!a) return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const Route = createFileRoute("/api/public/webhooks/asaas")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["ASAAS_WEBHOOK_TOKEN"];
        if (!secret) return new Response("Webhook não configurado", { status: 503 });
        if (!sameToken(request.headers.get("asaas-access-token"), secret))
          return new Response("Unauthorized", { status: 401 });
        const raw = await request.text();
        if (raw.length > 64_000) return new Response("Too large", { status: 413 });
        let parsed;
        try {
          parsed = schema.safeParse(JSON.parse(raw));
        } catch {
          return new Response("Invalid body", { status: 400 });
        }
        if (!parsed.success) return new Response("Invalid payload", { status: 400 });

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        // Ambiente explícito (não deduzido do formato da chave).
        const environment = process.env["ASAAS_ENVIRONMENT"];
        if (environment !== "production" && environment !== "sandbox")
          return new Response("Ambiente não configurado", { status: 503 });
        const eventId = `asaas:${parsed.data.id}`;
        const { error } = await db.from("payment_webhook_events").insert({
          event_id: eventId,
          provider: "asaas",
          environment,
          payload_hash: createHash("sha256").update(raw).digest("hex"),
          status: "received",
        });
        if (error?.code === "23505") {
          const previous = await db
            .from("payment_webhook_events")
            .select("status")
            .eq("event_id", eventId)
            .single();
          if (["processed", "ignored"].includes(previous.data?.status ?? ""))
            return Response.json({ ok: true, duplicate: true });
          if (previous.error) return new Response("Retry", { status: 503 });
        }
        if (error && error.code !== "23505") return new Response("Erro", { status: 500 });

        if (!parsed.data.payment || !parsed.data.event.startsWith("PAYMENT_")) {
          await db
            .from("payment_webhook_events")
            .update({ status: "ignored", processed_at: new Date().toISOString() })
            .eq("event_id", eventId);
          return Response.json({ ok: true });
        }
        try {
          if (environment === "production") {
            const { mayProcessAsaasControlledTest } =
              await import("@/lib/asaas-controlled-test.server");
            if (!(await mayProcessAsaasControlledTest({ paymentId: parsed.data.payment.id }))) {
              // Keep the original ID/hash and nonterminal state. Acknowledged, not processed/deleted.
              const saved = await db
                .from("payment_webhook_events")
                .update({
                  error_message:
                    "Preservado fora do teste Admin autorizado; nenhum pedido ou recarga alterado.",
                })
                .eq("event_id", eventId);
              if (saved.error) throw new Error("Falha ao preservar evento.");
              return Response.json({ ok: true, preserved: true });
            }
          }
          // Pedido do checkout criado no Asaas de produção: regra única (valor exato, prazo, entrega única).
          const { data: prd } = await db
            .from("payment_attempts")
            .select("id")
            .eq("external_reference", `asaas-prd:${parsed.data.payment.id}`)
            .maybeSingle();
          if (prd) {
            const { applyAsaasProductionOrder } = await import("@/lib/asaas-production.server");
            const result = await applyAsaasProductionOrder(parsed.data.payment.id);
            if (
              [
                "expire_retry",
                "reference_mismatch",
                "environment_mismatch",
                "unknown_payment",
              ].includes(result.result)
            )
              throw new Error("Reprocessamento necessário");
            await db
              .from("payment_webhook_events")
              .update({ status: "processed", processed_at: new Date().toISOString() })
              .eq("event_id", eventId);
            return Response.json({ ok: true });
          }
          // Pedido de Proxy criado no Asaas de produção: mesma regra (relê na API, valor exato, entrega única).
          const { data: proxyF } = await db
            .from("proxy_fulfillments")
            .select("id")
            .eq("payment_reference", `asaas:${parsed.data.payment.id}`)
            .maybeSingle();
          if (proxyF) {
            const { applyAsaasProxyPix } = await import("@/lib/asaas-proxy.server");
            const result = await applyAsaasProxyPix(parsed.data.payment.id);
            if (["expire_retry", "reference_mismatch"].includes(result.result ?? ""))
              throw new Error("Reprocessamento necessário");
            await db
              .from("payment_webhook_events")
              .update({ status: "processed", processed_at: new Date().toISOString() })
              .eq("event_id", eventId);
            return Response.json({ ok: true });
          }
          // Recarga de saldo de produção: relê no Asaas e só marca "aguardando liberação" (awaiting_review);
          // o crédito continua exigindo aprovação humana em Financeiro → Recargas.
          if (environment === "production") {
            const { data: topup } = await db
              .from("wallet_topups")
              .select("id")
              .eq("provider_payment_id", parsed.data.payment.id)
              .eq("environment", "production")
              .eq("provider", "asaas")
              .maybeSingle();
            if (topup) {
              const { asaas, applyAsaasPayment } = await import("@/lib/asaas.server");
              const payment = await asaas.getPayment(parsed.data.payment.id);
              await applyAsaasPayment(payment);
              await db
                .from("payment_webhook_events")
                .update({ status: "processed", processed_at: new Date().toISOString() })
                .eq("event_id", eventId);
              return Response.json({ ok: true });
            }
          }
          // Production never falls through to legacy order handling.
          if (environment === "production") {
            // Distingue evento de teste/externo de inconsistência real: relê o pagamento na API do Asaas.
            const { asaas, AsaasError } = await import("@/lib/asaas.server");
            let payment;
            try {
              payment = await asaas.getPayment(parsed.data.payment.id);
            } catch (err) {
              if (err instanceof AsaasError && err.code === "http" && err.status === 404) {
                // Pagamento inexistente no Asaas: evento de teste/painel, sem pedido na loja.
                // Registra como ignorado e confirma (200) para encerrar as retentativas — sem creditar, confirmar ou entregar nada.
                await db
                  .from("payment_webhook_events")
                  .update({
                    status: "ignored",
                    processed_at: new Date().toISOString(),
                    error_message: "Pagamento inexistente no Asaas; evento sem pedido ignorado.",
                  })
                  .eq("event_id", eventId);
                return Response.json({ ok: true, ignored: true });
              }
              // Falha temporária (rede/5xx do Asaas): mantém erro para nova tentativa.
              throw err;
            }
            // Pagamento existe no Asaas mas sem tentativa na loja:
            // - referência "order:<id>" ou "proxy:<id>" → pedido legítimo com inconsistência de vínculo: mantém erro para nova tentativa.
            // - outra referência (ou nenhuma) → cobrança criada fora da loja: ignora com 200, sem tocar em pedidos.
            if (
              !payment.externalReference?.startsWith("order:") &&
              !payment.externalReference?.startsWith("proxy:")
            ) {
              await db
                .from("payment_webhook_events")
                .update({
                  status: "ignored",
                  processed_at: new Date().toISOString(),
                  error_message: "Cobrança externa à loja (sem referência de pedido); ignorada.",
                })
                .eq("event_id", eventId);
              return Response.json({ ok: true, ignored: true });
            }
            throw new Error("Tentativa autorizada não encontrada.");
          }
          const { asaas, applyAsaasPayment } = await import("@/lib/asaas.server");
          const payment = await asaas.getPayment(parsed.data.payment.id);
          const result = await applyAsaasPayment(payment);
          await db
            .from("payment_webhook_events")
            .update({
              status: result.matched ? "processed" : "ignored",
              processed_at: new Date().toISOString(),
            })
            .eq("event_id", eventId);
          return Response.json({ ok: true });
        } catch (err) {
          // Libera o id do evento: a nova tentativa do Asaas é processada (não cai em "repetido").
          // Registra a causa raiz para diagnóstico (ex.: falha temporária ao reler o pagamento na API do Asaas).
          const cause = err instanceof Error ? err.message.slice(0, 160) : "erro desconhecido";
          await db
            .from("payment_webhook_events")
            .update({
              status: "failed",
              error_message: `Falha ao processar (${cause}); liberado para nova tentativa.`,
              event_id: `${eventId}:failed:${Date.now()}`,
            })
            .eq("event_id", eventId);
          return new Response("Retry", { status: 500 });
        }
      },
    },
  },
});
