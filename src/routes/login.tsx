import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth-page";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Entrar | Franco Contingência" },
      { name: "description", content: "Acesse sua conta no marketplace Franco Contingência." },
      { property: "og:title", content: "Entrar | Franco Contingência" },
      {
        property: "og:description",
        content: "Acesse sua conta no marketplace Franco Contingência.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <AuthPage mode="login" />,
});
