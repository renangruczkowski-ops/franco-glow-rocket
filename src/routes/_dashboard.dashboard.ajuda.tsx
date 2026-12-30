import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { useCustomerPortal } from "@/lib/use-customer-portal";

export const Route = createFileRoute("/_dashboard/dashboard/ajuda")({
  head: () => ({
    meta: [
      { title: "Ajuda | Franco Contingência" },
      { name: "description", content: "Perguntas frequentes e canais de atendimento Franco." },
      { property: "og:title", content: "Ajuda | Franco Contingência" },
      { property: "og:description", content: "Encontre ajuda para sua conta e pedidos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: HelpPage,
});

function HelpPage() {
  const { data, isLoading } = useCustomerPortal();
  const [query, setQuery] = useState("");
  const faq = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (data?.faq ?? []).filter(
      (item) =>
        !term ||
        item.question.toLowerCase().includes(term) ||
        item.answer.toLowerCase().includes(term),
    );
  }, [data, query]);
  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;
  const hours =
    typeof data.settings["support.hours_text"] === "string"
      ? (data.settings["support.hours_text"] as string)
      : "";
  return (
    <>
      <DashboardPageHeader
        title="Ajuda"
        description="Perguntas frequentes e o caminho certo para cada necessidade."
      />
      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-lg border border-border bg-surface p-5">
          <h2 className="font-semibold">Pedidos</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Acompanhe pagamento, processamento e entrega.
          </p>
          <Button asChild variant="outline" className="mt-5">
            <Link to="/dashboard/pedidos">Ver pedidos</Link>
          </Button>
        </section>
        <section className="rounded-lg border border-border bg-surface p-5">
          <h2 className="font-semibold">Carteira</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Consulte saldo, bônus e movimentações.
          </p>
          <Button asChild variant="outline" className="mt-5">
            <Link to="/dashboard/carteira">Ver carteira</Link>
          </Button>
        </section>
        <section className="rounded-lg border border-border bg-surface p-5">
          <h2 className="font-semibold">Atendimento</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {hours || "Abra uma solicitação para a equipe."}
          </p>
          <Button asChild variant="outline" className="mt-5">
            <Link to="/dashboard/suporte">Abrir suporte</Link>
          </Button>
        </section>
      </div>
      <section className="mt-8">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-xl font-semibold">Perguntas frequentes</h2>
          <div className="relative sm:w-72">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar dúvida"
              className="pl-9"
            />
          </div>
        </div>
        {faq.length === 0 ? (
          <DashboardEmpty
            title="Nenhuma resposta encontrada"
            description="Tente outra busca ou abra um atendimento com a equipe."
          />
        ) : (
          <div className="rounded-lg border border-border bg-surface px-5">
            <Accordion type="single" collapsible>
              {faq.map((item) => (
                <AccordionItem key={item.id} value={item.id}>
                  <AccordionTrigger className="text-left">{item.question}</AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">
                    {item.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        )}
      </section>
    </>
  );
}
