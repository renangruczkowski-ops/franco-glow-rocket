import { createFileRoute } from "@tanstack/react-router";
import { SmsActivationDetail } from "@/components/sms-brasil/activations";
export const Route = createFileRoute("/sms/ativacoes/$id")({
  head: () => ({
    meta: [
      { title: "Detalhes da ativação SMS | Franco Contingência" },
      {
        name: "description",
        content: "Consulte de forma privada o número, código e estado da sua ativação SMS.",
      },
      { property: "og:title", content: "Ativação SMS Brasil Franco" },
      {
        property: "og:description",
        content: "Número e código privados da sua ativação brasileira.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});
function Page() {
  const { id } = Route.useParams();
  return <SmsActivationDetail id={id} />;
}
