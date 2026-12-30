import { createFileRoute } from "@tanstack/react-router";
import { createHash } from "crypto";
import { z } from "zod";

/**
 * Aviso automático do Binance Pay. O conteúdo do aviso NUNCA é usado para confirmar:
 * só o número da ordem é lido, e o servidor relê a ordem na API da Binance (valor, moeda, status)
 * antes de mudar pedido ou recarga. Antes disso, a assinatura RSA-SHA256 do aviso é verificada (binance-webhook-signature.ts);
 * aviso sem assinatura válida é recusado sem consulta e sem gravação.
 */
const schema = z.object({
  bizType: z.string().max(40),
  bizIdStr: z.string().max(80).optional(),
  bizStatus: z.string().max(40).optional(),
  data: z.string().max(20_000),
});

// Webhook Common Rules: o Binance considera entregue só HTTP 200 com returnCode "SUCCESS"; qualquer outra resposta gera reenvio.
const ok = () => Response.json({ returnCode: "SUCCESS", returnMessage: null });
const fail = (status: number, msg: string) =>
  Response.json({ returnCode: "FAIL", returnMessage: msg }, { status });

export const Route = createFileRoute("/api/public/webhooks/binance")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 64_000) return fail(413, "too_large");
        // Assinatura verificada sobre o corpo bruto ANTES de interpretar ou consultar qualquer coisa.
        const { verifyBinanceWebhook } = await import("@/lib/binance.server");
        const sig = await verifyBinanceWebhook(request.headers, raw);
        if (!sig.ok)
          return sig.reason === "cert_fetch_failed"
            ? fail(503, "retry")
            : fail(401, "invalid_signature");
        let parsed;
        try {
          parsed = schema.safeParse(JSON.parse(raw));
        } catch {
          return fail(400, "invalid_body");
        }
        if (!parsed.success) return fail(400, "invalid_payload");
        if (parsed.data.bizType !== "PAY") return ok();
        let tradeNo: string | null = null;
        try {
          const inner = JSON.parse(parsed.data.data) as { merchantTradeNo?: unknown };
          tradeNo = typeof inner.merchantTradeNo === "string" ? inner.merchantTradeNo : null;
        } catch {
          /* ignora */
        }
        if (!tradeNo || !/^F[OW][0-9a-f]{30}$/.test(tradeNo)) return ok();

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const eventId = `binance:${parsed.data.bizIdStr ?? tradeNo}:${parsed.data.bizStatus ?? ""}`;
        await db.from("payment_webhook_events").insert({
          event_id: eventId,
          provider: "binance",
          environment: "production",
          payload_hash: createHash("sha256").update(raw).digest("hex"),
          status: "received",
        });
        const { applyBinanceCharge } = await import("@/lib/binance.server");
        try {
          const result = await applyBinanceCharge(tradeNo);
          await db
            .from("payment_webhook_events")
            .update({ status: result === "unknown" ? "ignored" : "processed" })
            .eq("event_id", eventId);
          return ok();
        } catch (e) {
          console.error("binance-webhook", e instanceof Error ? e.message.slice(0, 80) : "erro");
          await db
            .from("payment_webhook_events")
            .update({ status: "failed" })
            .eq("event_id", eventId);
          return fail(503, "retry");
        }
      },
    },
  },
});
