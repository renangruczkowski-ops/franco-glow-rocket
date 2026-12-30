import { ArrowLeft, Sparkles } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export function ComingSoonPage({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="page-glow flex min-h-[calc(100vh-20rem)] items-center border-b border-border px-5 py-20">
        <div className="mx-auto w-full max-w-3xl text-center">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase text-brand-light">
            <Sparkles className="size-4" /> {eyebrow}
          </p>
          <h1 className="mt-5 font-display text-4xl font-semibold sm:text-6xl">{title}</h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-muted-foreground">
            {description}
          </p>
          <Button asChild variant="outline" className="mt-8">
            <Link to="/">
              <ArrowLeft /> Voltar ao início
            </Link>
          </Button>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
