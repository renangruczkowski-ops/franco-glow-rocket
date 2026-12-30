import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";
import { z } from "zod";

/**
 * Webhook do Asaas SANDBOX. Token próprio (ASAAS_SANDBOX_WEBHOOK_TOKEN), separado da chave de API.
 * Só afeta asaas_sandbox_tests; status sempre relido na API sandbox; eventos repetidos ignorados.
 */
const schema = z.object({
  id: z.string().min(1).max(120),
  event: z.string().min(1).max(80),
  payment: z.object({ id: z.string().min(1).max(80) }).optional(),
});

function same(a: string | null, b: string) {
  if (!a) return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const Route = createFileRoute("/api/public/webhooks/asaas-sandbox")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["ASAAS_SANDBOX_WEBHOOK_TOKEN"];
        if (!secret) return new Response("Webhook não configurado", { status: 503 });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        if (!same(request.headers.get("asaas-access-token"), secret)) {
          await db.from("asaas_sandbox_webhook_log").insert({ outcome: "rejected_token" });
          return new Response("Unauthorized", { status: 401 });
        }
        const raw = await request.text();
        if (raw.length > 64_000) return new Response("Too large", { status: 413 });
        let parsed;
        try {
          parsed = schema.safeParse(JSON.parse(raw));
        } catch {
          return new Response("Invalid body", { status: 400 });
        }
        if (!parsed.success) return new Response("Invalid payload", { status: 400 });
        const { id, event, payment } = parsed.data;

        const ins = await db
          .from("asaas_sandbox_webhook_log")
          .insert({
            event_id: id,
            event_type: event,
            payment_id: payment?.id ?? null,
            outcome: "received",
          })
          .select("id")
          .single();
        if (ins.error?.code === "23505") {
          await db.from("asaas_sandbox_webhook_log").insert({
            event_type: event,
            payment_id: payment?.id ?? null,
            outcome: "duplicate_ignored",
          });
          return Response.json({ ok: true, duplicate: true });
        }
        if (ins.error) return new Response("Erro", { status: 500 });
        const setOutcome = (outcome: string) =>
          db.from("asaas_sandbox_webhook_log").update({ outcome }).eq("id", ins.data.id);
        // Falha temporária: libera o id do evento para que a nova tentativa do Asaas seja processada
        // (senão a reentrega cairia em "duplicate_ignored" e o pagamento nunca seria aplicado).
        const releaseForRetry = (outcome: string) =>
          db
            .from("asaas_sandbox_webhook_log")
            .update({ outcome, event_id: null })
            .eq("id", ins.data.id);

        if (!payment) {
          await setOutcome("ignored");
          return Response.json({ ok: true });
        }
        const { data: test } = await db
          .from("asaas_sandbox_tests")
          .select("id")
          .eq("asaas_payment_id", payment.id)
          .maybeSingle();
        if (!test) {
          // Pedido de teste do checkout (ambiente sandbox): mesma regra idempotente do PIX de pedido.
          try {
            const { applyAsaasSandboxOrderPayment } = await import("@/lib/asaas-sandbox.server");
            const r = await applyAsaasSandboxOrderPayment(payment.id);
            await setOutcome(
              r.result === "unknown_payment" ? "ignored_unknown_payment" : `order:${r.result}`,
            );
            return Response.json({ ok: true }, { headers: { "x-sbx-rule": "observed-v3" } });
          } catch {
            await releaseForRetry("order:failed_retry");
            return new Response("Erro", { status: 500, headers: { "x-sbx-rule": "observed-v3" } });
          }
        }
        try {
          const { asaasSandbox, SANDBOX_PAID } = await import("@/lib/asaas-sandbox.server");
          const p = await asaasSandbox.getPayment(payment.id);
          if (!SANDBOX_PAID.has(p.status)) {
            await setOutcome(`not_paid:${p.status}`);
            return Response.json({ ok: true });
          }
          const { data: changed, error } = await db.rpc("asaas_sandbox_confirm", {
            p_payment_id: payment.id,
            p_received_cents: Math.round(p.value * 100),
            p_provider_status: p.status,
          });
          if (error) throw error;
          await setOutcome(changed ? "confirmed" : "already_confirmed");
          return Response.json({ ok: true });
        } catch {
          await releaseForRetry("failed_retry");
          return new Response("Erro", { status: 500 });
        }
      },
    },
  },
});
