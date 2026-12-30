import { createFileRoute } from "@tanstack/react-router";
import { ComingSoonPage } from "@/components/coming-soon-page";

export const Route = createFileRoute("/conteudos")({
  head: () => ({
    meta: [
      { title: "Conteúdos | Franco Contingência" },
      {
        name: "description",
        content: "Conteúdos da Franco Contingência sobre ativos e operações digitais.",
      },
      { property: "og:title", content: "Conteúdos | Franco Contingência" },
      {
        property: "og:description",
        content: "Uma nova área de conteúdos sobre ativos e operações digitais está chegando.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <ComingSoonPage
      eyebrow="Conteúdos"
      title="Em breve"
      description="Estamos preparando conteúdos práticos para ajudar sua operação a avançar com mais clareza."
    />
  ),
});
