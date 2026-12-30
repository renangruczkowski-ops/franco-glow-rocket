import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap, LockKeyhole, ArrowLeft, BookOpen, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_dashboard/dashboard/mentorias")({
  head: () => ({
    meta: [
      { title: "Minhas mentorias | Franco Contingência" },
      { name: "description", content: "Área de membros das mentorias Franco." },
      { property: "og:title", content: "Minhas mentorias | Franco Contingência" },
      { property: "og:description", content: "Acompanhe seus conteúdos de formação Franco." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MemberMentorias,
});
function MemberMentorias() {
  return (
    <section>
      <Button asChild variant="ghost" className="mb-6 gap-2 px-0 text-muted-foreground">
        <Link to="/mentorias">
          <ArrowLeft className="size-4" />
          Mentorias Franco
        </Link>
      </Button>
      <div className="flex items-center gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <GraduationCap className="size-7" />
        </span>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Minhas mentorias</h1>
      </div>
      <div className="mt-8 border-y border-border py-10 sm:py-14">
        <div className="flex max-w-xl flex-col items-start">
          <span className="relative text-brand-light">
            <BookOpen className="size-12" />
            <LockKeyhole className="absolute -bottom-1 -right-2 size-6 bg-background text-muted-foreground" />
          </span>
          <h2 className="mt-6 text-xl font-semibold">Nenhum conteúdo disponível ainda</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Os materiais das mentorias ainda não foram disponibilizados.
          </p>
          <Button asChild variant="outline" className="mt-6 rounded-lg">
            <Link to="/mentorias">
              Ver mentorias
              <ArrowUpRightIcon />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
function ArrowUpRightIcon() {
  return <ArrowUpRight className="size-4" />;
}
