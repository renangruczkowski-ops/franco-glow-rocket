import { createFileRoute } from "@tanstack/react-router";
import { ComingSoonPage } from "@/components/coming-soon-page";
export const Route = createFileRoute("/conteudos-gratuitos")({
  head: () => ({
    meta: [
      { title: "Conteúdos Gratuitos | Franco Contingência" },
      { name: "description", content: "Guias e materiais gratuitos para sua operação digital." },
      { property: "og:title", content: "Conteúdos Gratuitos | Franco Contingência" },
      {
        property: "og:description",
        content: "Conteúdos práticos gratuitos da Franco Contingência.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ComingSoonPage
      eyebrow="Biblioteca gratuita"
      title="Conteúdos Gratuitos"
      description="Guias, materiais e conteúdos práticos serão publicados aqui para apoiar sua operação."
    />
  ),
});
