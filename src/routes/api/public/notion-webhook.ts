import { createFileRoute } from "@tanstack/react-router";
import { createHash, createHmac, timingSafeEqual } from "crypto";

// Webhook do Notion para a sincronização de BMs.
//
// Segurança:
//  1. Verificação exige autorização temporária criada pelo Super Admin (uso único).
//  2. Eventos: exigem cabeçalho X-Notion-Signature = "sha256=" + HMAC-SHA256(token ativo, corpo bruto),
//     comparado em tempo constante. Sem assinatura válida → 401.
//  3. Só eventos da base autorizada disparam sincronização.
//  4. Eventos repetidos (mesmo id) são ignorados; a sincronização também é idempotente.

const AUTHORIZED_IDS = new Set([
  "3e9dc30a318d80e4b05cf6d696fce0b7", // database
  "238dc30a318d82d5b333872fff5aaf43", // data source
]);
const norm = (id: unknown) => (typeof id === "string" ? id.replace(/-/g, "").toLowerCase() : "");

type WebhookSettings = {
  active_token?: string | null;
  pending_token?: string | null;
  pending_received_at?: string | null;
  activated_at?: string | null;
  recent_event_ids?: string[];
  last_event_at?: string | null;
  setup_nonce_hash?: string | null;
  setup_expires_at?: string | null;
  pending_verified?: boolean;
};

export const Route = createFileRoute("/api/public/notion-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 100_000) return new Response("too large", { status: 413 });
        let body: Record<string, any>;
        try {
          body = JSON.parse(raw);
        } catch {
          return new Response("invalid body", { status: 400 });
        }

        if (!body || typeof body !== "object" || Array.isArray(body))
          return new Response("invalid body", { status: 400 });
        const signature = request.headers.get("x-notion-signature");
        const setupKey = new URL(request.url).searchParams.get("setup");
        if (!signature && !setupKey) return new Response("unauthorized", { status: 401 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: stored, error: readError } = await supabaseAdmin
          .from("site_settings")
          .select("value")
          .eq("key", "notion_webhook")
          .maybeSingle();
        if (readError) return new Response("Retry", { status: 503 });
        const cfg = (stored?.value ?? {}) as WebhookSettings;

        if (!signature && typeof body["verification_token"] === "string") {
          if (cfg.active_token) return new Response("already configured", { status: 409 });
          if (
            !setupKey ||
            !cfg.setup_nonce_hash ||
            !cfg.setup_expires_at ||
            Date.parse(cfg.setup_expires_at) <= Date.now()
          )
            return new Response("unauthorized", { status: 401 });
          const hash = createHash("sha256").update(setupKey).digest("hex");
          const a = Buffer.from(hash),
            b = Buffer.from(cfg.setup_nonce_hash);
          if (a.length !== b.length || !timingSafeEqual(a, b))
            return new Response("unauthorized", { status: 401 });
          const token = body["verification_token"];
          if (!/^[A-Za-z0-9_-]{16,200}$/.test(token))
            return new Response("invalid token", { status: 400 });
          const value = {
            ...cfg,
            pending_token: token,
            pending_verified: true,
            pending_received_at: new Date().toISOString(),
            setup_nonce_hash: null,
            setup_expires_at: null,
          };
          // Compare-and-swap consumes the authorization exactly once, including concurrent requests.
          const { data: updated, error } = await supabaseAdmin
            .from("site_settings")
            .update({ value, is_public: false })
            .eq("key", "notion_webhook")
            .eq("value", JSON.stringify(stored?.value))
            .select("key");
          if (error) return new Response("Retry", { status: 503 });
          if (!updated?.length) return new Response("setup already consumed", { status: 409 });
          return Response.json({ ok: true, pending: true });
        }
        if ("verification_token" in body) return new Response("unauthorized", { status: 401 });

        if (!cfg.active_token || !signature) return new Response("unauthorized", { status: 401 });
        const expected =
          "sha256=" + createHmac("sha256", cfg.active_token).update(raw).digest("hex");
        const a = Buffer.from(signature);
        const b = Buffer.from(expected);
        if (a.length !== b.length || !timingSafeEqual(a, b))
          return new Response("invalid signature", { status: 401 });

        const eventId = typeof body["id"] === "string" ? body["id"] : null;
        const recent = cfg.recent_event_ids ?? [];
        if (eventId && recent.includes(eventId))
          return Response.json({ ok: true, duplicate: true });

        const parentId = norm(body?.["data"]?.["parent"]?.["id"]);
        const entityId = norm(body?.["entity"]?.["id"]);
        const authorized = AUTHORIZED_IDS.has(parentId) || AUTHORIZED_IDS.has(entityId);

        await supabaseAdmin
          .from("site_settings")
          .update({
            value: {
              ...cfg,
              recent_event_ids: eventId ? [eventId, ...recent].slice(0, 200) : recent,
              last_event_at: new Date().toISOString(),
            },
          })
          .eq("key", "notion_webhook");

        if (!authorized) return Response.json({ ok: true, ignored: "outra base" });

        try {
          const { runNotionSync } = await import("@/lib/notion-sync.server");
          const result = await runNotionSync(supabaseAdmin, "webhook", null);
          return Response.json({ ok: result.ok, paused: result.paused });
        } catch (err) {
          console.error("notion webhook sync failed:", err);
          return Response.json({ ok: false, error: "sync failed" });
        }
      },
    },
  },
});
