import { createFileRoute } from "@tanstack/react-router";
import { ToolsList } from "@/components/tools-dialog";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const Route = createFileRoute("/ferramentas")({
  head: () => ({
    meta: [
      { title: "Ferramentas | Franco Contingência" },
      {
        name: "description",
        content: "Ferramentas selecionadas pela Franco Contingência para operações digitais.",
      },
      { property: "og:title", content: "Ferramentas | Franco Contingência" },
      { property: "og:description", content: "Extensões oficiais para sua operação digital." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="font-display text-3xl font-semibold">Ferramentas</h1>
        <ToolsList />
      </main>
      <SiteFooter />
    </div>
  ),
});
