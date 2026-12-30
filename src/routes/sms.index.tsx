import { createFileRoute } from "@tanstack/react-router";
import { SmsCatalog } from "@/components/sms-brasil/catalog";
export const Route = createFileRoute("/sms/")({
  head: () => ({
    meta: [
      { title: "SMS Brasil — R$ 1 por ativação | Franco Contingência" },
      {
        name: "description",
        content:
          "Consulte serviços brasileiros e acompanhe suas ativações SMS na Franco Contingência. Preço público R$ 1 por ativação.",
      },
      { property: "og:title", content: "SMS Brasil | Franco Contingência" },
      {
        property: "og:description",
        content: "Números brasileiros e recebimento privado de SMS. R$ 1 por ativação.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SmsCatalog,
});
