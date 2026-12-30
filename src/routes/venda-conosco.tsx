import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, Building2, Handshake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useAuth } from "@/lib/auth-context";
export const Route = createFileRoute("/venda-conosco")({
  head: () => ({
    meta: [
      { title: "Venda conosco | Franco Contingência" },
      {
        name: "description",
        content: "Solicite uma análise para fornecer ativos pela Franco Contingência.",
      },
      { property: "og:title", content: "Venda conosco | Franco Contingência" },
      {
        property: "og:description",
        content: "Conheça o processo para se tornar fornecedor Franco.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SellWithUs,
});
function SellWithUs() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <section className="page-glow border-b border-border">
          <div className="mx-auto max-w-5xl px-5 py-20 text-center lg:px-8">
            <div className="mx-auto flex size-14 items-center justify-center rounded-lg bg-accent text-brand-light">
              <Handshake />
            </div>
            <h1 className="mt-7 font-display text-4xl font-semibold sm:text-5xl">Venda conosco</h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-muted-foreground">
              Forneça ativos através da Franco Contingência. Cada solicitação passa por análise
              antes de qualquer produto ser disponibilizado.
            </p>
            <Button asChild className="mt-8">
              <Link to={user ? "/dashboard/fornecedor" : "/cadastro"}>
                {user ? "Enviar solicitação" : "Criar conta para começar"}
                <ArrowRight />
              </Link>
            </Button>
          </div>
        </section>
        <section className="mx-auto grid max-w-5xl gap-4 px-5 py-14 md:grid-cols-2 lg:px-8">
          <article className="rounded-lg border border-border bg-surface p-6">
            <Building2 className="size-5 text-brand-light" />
            <h2 className="mt-5 font-display text-xl font-semibold">Identificação empresarial</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Informe CNPJ válido e razão social para iniciar sua análise.
            </p>
          </article>
          <article className="rounded-lg border border-border bg-surface p-6">
            <BadgeCheck className="size-5 text-brand-light" />
            <h2 className="mt-5 font-display text-xl font-semibold">Análise da Franco</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              A aprovação e as futuras condições comerciais serão definidas pela equipe.
            </p>
          </article>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
