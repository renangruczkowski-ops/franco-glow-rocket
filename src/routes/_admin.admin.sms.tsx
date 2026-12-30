import { createFileRoute } from "@tanstack/react-router";
import { SmsAdmin } from "@/components/sms-brasil/admin";
export const Route = createFileRoute("/_admin/admin/sms")({
  head: () => ({
    meta: [
      { title: "Admin SMS Brasil | Franco Contingência" },
      {
        name: "description",
        content: "Administração centralizada de ativações, regras e relatórios SMS Brasil.",
      },
      { property: "og:title", content: "Administração SMS Brasil Franco" },
      { property: "og:description", content: "Gestão protegida do módulo SMS Brasil." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SmsAdmin,
});
