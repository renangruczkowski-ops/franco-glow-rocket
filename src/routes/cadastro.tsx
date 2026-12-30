import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth-page";

export const Route = createFileRoute("/cadastro")({
  head: () => ({
    meta: [
      { title: "Criar conta | Franco Contingência" },
      { name: "description", content: "Crie sua conta no marketplace Franco Contingência." },
      { property: "og:title", content: "Criar conta | Franco Contingência" },
      { property: "og:description", content: "Crie sua conta no marketplace Franco Contingência." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <AuthPage mode="cadastro" />,
});
