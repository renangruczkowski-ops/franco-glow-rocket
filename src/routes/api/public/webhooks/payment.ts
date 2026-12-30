import { createFileRoute } from "@tanstack/react-router";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";

/**
 * Recebimento de webhooks de pagamento (somente registro).
 *
 * - Exige assinatura HMAC-SHA256 do corpo bruto no cabeçalho `x-webhook-signature`.
 * - O segredo vem do secret de backend PAYMENT_WEBHOOK_SECRET; sem ele configurado
 *   o endpoint responde 503 e nenhuma integração real fica ativa.
 * - Valida o corpo com Zod e grava apenas o evento em payment_webhook_events
 *   (idempotente por event_id). NÃO altera saldo, pedido ou estoque.
 * - Limite de requisições por IP (best-effort em memória) contra abuso.
 */

const bodySchema = z.object({
  event_id: z.string().min(1).max(120),
  provider: z
    .string()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9_-]+$/i),
  type: z.string().min(1).max(80),
  environment: z.enum(["sandbox", "production"]).default("sandbox"),
  data: z.record(z.string(), z.unknown()).optional(),
});

const hits = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    if (hits.size > 10_000) hits.clear();
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

function validSignature(signature: string | null, rawBody: string, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const received = signature.replace(/^sha256=/, "");
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const Route = createFileRoute("/api/public/webhooks/payment")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip =
          request.headers.get("cf-connecting-ip") ??
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          "unknown";
        if (rateLimited(ip)) return new Response("Too many requests", { status: 429 });

        const secret = process.env["PAYMENT_WEBHOOK_SECRET"];
        if (!secret) return new Response("Webhook não configurado", { status: 503 });

        const rawBody = await request.text();
        if (rawBody.length > 64_000) return new Response("Payload muito grande", { status: 413 });

        if (!validSignature(request.headers.get("x-webhook-signature"), rawBody, secret)) {
          return new Response("Invalid signature", { status: 401 });
        }

        let payload: unknown;
        try {
          payload = JSON.parse(rawBody);
        } catch {
          return new Response("Invalid body", { status: 400 });
        }
        const parsed = bodySchema.safeParse(payload);
        if (!parsed.success) return new Response("Invalid payload", { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.from("payment_webhook_events").insert({
          event_id: `${parsed.data.provider}:${parsed.data.event_id}`,
          provider: parsed.data.provider,
          payload_hash: createHash("sha256").update(rawBody).digest("hex"),
          environment: parsed.data.environment,
          status: "received",
        });

        if (error) {
          // Violação de unicidade = evento já registrado: idempotente, responde 200.
          if (error.code === "23505") return Response.json({ ok: true, duplicate: true });
          return new Response("Erro ao registrar evento", { status: 500 });
        }
        return Response.json({ ok: true });
      },
    },
  },
});
