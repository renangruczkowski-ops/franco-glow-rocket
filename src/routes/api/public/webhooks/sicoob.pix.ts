import { createFileRoute } from "@tanstack/react-router";
import { handleSicoobWebhook } from "@/lib/sicoob-webhook.server";

export const Route = createFileRoute("/api/public/webhooks/sicoob/pix")({
  server: { handlers: { POST: ({ request }) => handleSicoobWebhook(request) } },
});
