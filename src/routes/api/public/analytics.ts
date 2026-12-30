import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { sanitizePath } from "@/lib/analytics";

/**
 * Ingestão pública do Franco Analytics.
 * - Valida formato e tamanho, descarta campos fora da lista permitida (sem PII).
 * - Limite de requisições por IP (best-effort em memória) contra abuso.
 * - Grava via service_role; a tabela não é acessível diretamente pelo navegador.
 */

const eventSchema = z.object({
  event: z
    .string()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9_:-]+$/i),
  session_id: z.string().max(80).optional(),
  page: z.string().max(200).optional(),
  entity_type: z.string().max(60).optional(),
  entity_id: z.string().max(120).optional(),
  metadata: z
    .record(z.string().max(60), z.union([z.string().max(200), z.number(), z.boolean()]))
    .optional(),
  utms: z
    .object({
      utm_source: z.string().max(120).optional(),
      utm_medium: z.string().max(120).optional(),
      utm_campaign: z.string().max(120).optional(),
    })
    .optional(),
  referrer: z.string().max(120).optional(),
  element: z
    .string()
    .max(80)
    .regex(/^[a-z0-9_:./-]+$/i)
    .optional(),
  device: z.enum(["mobile", "tablet", "desktop"]).optional(),
});

const bodySchema = z.object({ events: z.array(eventSchema).min(1).max(20) });

const hits = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 120;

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

export const Route = createFileRoute("/api/public/analytics")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip =
          request.headers.get("cf-connecting-ip") ??
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          "unknown";
        if (rateLimited(ip)) return new Response("Too many requests", { status: 429 });

        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return new Response("Invalid body", { status: 400 });
        }
        const parsed = bodySchema.safeParse(payload);
        if (!parsed.success) return new Response("Invalid events", { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        // Usuário só é associado quando o token é válido (nunca confiamos em ID vindo do navegador).
        let userId: string | null = null;
        const auth = request.headers.get("authorization");
        if (auth?.startsWith("Bearer ")) {
          const { data } = await supabaseAdmin.auth.getUser(auth.slice(7));
          userId = data.user?.id ?? null;
        }
        const rows = parsed.data.events.map((event) => ({
          user_id: userId,
          device: event.device ?? null,
          element: event.element ?? null,
          event: event.event,
          session_id: event.session_id ?? null,
          page: event.page ? sanitizePath(event.page) : null,
          entity_type: event.entity_type ?? null,
          entity_id: event.entity_id ?? null,
          metadata: event.metadata ?? {},
          utm_source: event.utms?.utm_source ?? null,
          utm_medium: event.utms?.utm_medium ?? null,
          utm_campaign: event.utms?.utm_campaign ?? null,
          referrer: event.referrer ?? null,
        }));
        const { error } = await supabaseAdmin.from("analytics_events").insert(rows);
        if (error) return new Response("Failed", { status: 500 });
        return new Response("ok", { status: 200 });
      },
    },
  },
});
