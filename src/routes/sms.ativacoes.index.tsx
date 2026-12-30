import { createFileRoute } from "@tanstack/react-router";
import { SmsActivations } from "@/components/sms-brasil/activations";
export const Route = createFileRoute("/sms/ativacoes/")({
  head: () => ({
    meta: [
      { title: "Minhas ativações SMS | Franco Contingência" },
      { name: "description", content: "Histórico privado dos seus números e códigos SMS Brasil." },
      { property: "og:title", content: "Minhas ativações SMS Franco" },
      {
        property: "og:description",
        content: "Acompanhe suas ativações brasileiras na sua conta Franco.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SmsActivations,
});
