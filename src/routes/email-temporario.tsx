import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site-header";
import { ComingSoonPage } from "@/components/coming-soon-page";
import { TempEmailDemo } from "@/components/temp-email/temp-email-demo";
import { useAdminIdentity } from "@/lib/use-admin-identity";
import { SiteFooter } from "@/components/site-footer";
import { publicTempEmailEnabled } from "@/lib/temp-email/public-access";

function EmailTemporarioPage() {
  const { isAdmin } = useAdminIdentity();
  if (publicTempEmailEnabled || isAdmin)
    return (
      <div className="temp-mail-page">
        <SiteHeader />
        <main>
          <TempEmailDemo />
        </main>
        <SiteFooter />
      </div>
    );
  return (
    <ComingSoonPage
      eyebrow="Acesso gratuito"
      title="E-mail Temporário"
      description="Esta ferramenta gratuita será disponibilizada aqui, sem necessidade de login."
    />
  );
}

export const Route = createFileRoute("/email-temporario")({
  head: () => ({
    meta: [
      { title: "E-mail Temporário | Franco Contingência" },
      {
        name: "description",
        content:
          "E-mail temporário gratuito Franco: crie um endereço e acompanhe sua caixa de entrada para recebimento de mensagens.",
      },
      { property: "og:title", content: "E-mail Temporário | Franco Contingência" },
      {
        property: "og:description",
        content:
          "Endereço temporário gratuito e caixa de entrada Franco com atualização automática de mensagens.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EmailTemporarioPage,
});
