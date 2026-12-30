import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VIEW_FRAME_PREFIX } from "@/lib/view-mode";
import { useState } from "react";

export const Route = createFileRoute("/_admin/admin/visualizar/$userId")({
  head: () => ({
    meta: [
      { title: "Modo visualização | Admin Franco" },
      { name: "description", content: "Veja o painel do cliente como ele vê, somente leitura." },
      { property: "og:title", content: "Modo visualização | Admin Franco" },
      { property: "og:description", content: "Painel do cliente em modo somente leitura." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CustomerViewPage,
});

function CustomerViewPage() {
  const { userId } = Route.useParams();
  const [store, setStore] = useState(false);
  return (
    <div className="flex h-[calc(100vh-2rem)] flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/clientes">
            <ArrowLeft className="mr-1 size-4" />
            Voltar aos clientes
          </Link>
        </Button>
        <Button variant="outline" size="sm" onClick={() => setStore((value) => !value)}>
          <Eye className="mr-1 size-4" />
          {store ? "Ver painel do cliente" : "Ver loja como cliente"}
        </Button>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Eye className="size-4 text-primary" />
          Você vê o painel como o cliente vê. Nada pode ser alterado.
        </p>
      </div>
      <iframe
        key={`${userId}:${store}`}
        name={`${VIEW_FRAME_PREFIX}${userId}`}
        src={`${store ? "/" : "/dashboard"}?francoView=${userId}`}
        title="Painel do cliente (somente leitura)"
        className="min-h-0 w-full flex-1 rounded-xl border border-primary/30 bg-background"
      />
    </div>
  );
}
