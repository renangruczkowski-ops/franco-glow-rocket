import { createFileRoute } from "@tanstack/react-router";
import { handleSicoobWebhook } from "@/lib/sicoob-webhook.server";

/** URL cadastrada no Sicoob: /api/public/webhooks/sicoob?t=TOKEN — o Sicoob chama ?t=TOKEN/pix. */
export const Route = createFileRoute("/api/public/webhooks/sicoob")({
  server: { handlers: { POST: ({ request }) => handleSicoobWebhook(request) } },
});
