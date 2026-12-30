import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Copy, ExternalLink, PlayCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { usePartner } from "@/lib/site-config";
import rocketAsset from "@/assets/franco-rocket-official.png.asset.json";
export const Route = createFileRoute("/parcerias/multilogin")({
  head: () => ({
    meta: [
      { title: "Multilogin | Parcerias Franco Contingência" },
      {
        name: "description",
        content: "Conheça a parceria entre Franco Contingência e Multilogin.",
      },
      { property: "og:title", content: "Multilogin | Parcerias Franco" },
      {
        property: "og:description",
        content: "Benefícios, cupom e tutoriais da parceria Multilogin.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MultiloginPage,
});
function MultiloginPage() {
  const multiloginPartner = usePartner("multilogin");
  const [copied, setCopied] = useState(false);
  const available = multiloginPartner.active && Boolean(multiloginPartner.partnerUrl);
  async function copy() {
    if (!multiloginPartner.active || !multiloginPartner.coupon) return;
    await navigator.clipboard.writeText(multiloginPartner.coupon);
    setCopied(true);
    toast.success("Cupom copiado.");
  }
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <section className="page-glow overflow-hidden border-b border-border">
          <div className="mx-auto grid min-h-[480px] max-w-7xl items-center gap-10 px-5 py-14 lg:grid-cols-[1fr_.65fr] lg:px-8">
            <div>
              <p className="text-xs font-semibold uppercase text-brand-light">
                {multiloginPartner.active ? multiloginPartner.eyebrow : "Parceria em preparação"}
              </p>
              <h1 className="mt-4 max-w-3xl font-display text-4xl font-semibold sm:text-6xl">
                {multiloginPartner.name}
              </h1>
              <h2 className="mt-4 max-w-2xl font-display text-2xl font-semibold">
                {multiloginPartner.headline}
              </h2>
              <p className="mt-5 max-w-2xl leading-7 text-muted-foreground">
                {multiloginPartner.description}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                {available ? (
                  <Button asChild>
                    <a href={multiloginPartner.partnerUrl} target="_blank" rel="noreferrer">
                      Criar conta com desconto
                      <ExternalLink />
                    </a>
                  </Button>
                ) : (
                  <Button disabled>Parceria em breve</Button>
                )}
                <Button asChild variant="outline">
                  <Link to="/parcerias">
                    <ArrowLeft />
                    Todas as parcerias
                  </Link>
                </Button>
              </div>
            </div>
            <div className="relative flex min-h-72 items-center justify-center overflow-hidden rounded-lg border border-primary/30 bg-surface">
              <img
                src={multiloginPartner.bannerUrl || rocketAsset.url}
                alt={multiloginPartner.bannerUrl ? "Multilogin" : ""}
                aria-hidden={!multiloginPartner.bannerUrl}
                className="max-h-72 w-auto object-contain opacity-80"
              />
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-7xl px-5 py-14 lg:px-8">
          <div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
            <article className="rounded-lg border border-border bg-surface p-7">
              <p className="text-xs font-semibold uppercase text-brand-light">Cupom Franco</p>
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-md border border-dashed border-primary/50 bg-accent p-4">
                <strong className="min-w-0 truncate font-display text-xl">
                  {multiloginPartner.active && multiloginPartner.coupon
                    ? multiloginPartner.coupon
                    : "Em breve"}
                </strong>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={copy}
                  disabled={!multiloginPartner.active || !multiloginPartner.coupon}
                >
                  {copied ? <Check /> : <Copy />}Copiar cupom
                </Button>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                A condição oficial aparecerá aqui quando a parceria estiver ativa.
              </p>
            </article>
            <div className="grid gap-4 sm:grid-cols-3">
              {multiloginPartner.benefits.map((item) => (
                <article key={item} className="rounded-lg border border-border bg-surface p-5">
                  <ShieldCheck className="size-5 text-brand-light" />
                  <h3 className="mt-5 font-semibold">{item}</h3>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="border-y border-border bg-background-secondary py-14">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <h2 className="font-display text-3xl font-semibold">Tutoriais e aulas</h2>
            {multiloginPartner.active && multiloginPartner.tutorialVideos.length ? (
              <div className="mt-7 grid gap-4 md:grid-cols-3">
                {multiloginPartner.tutorialVideos.map((video) => (
                  <a
                    key={video.url}
                    href={video.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-border bg-surface p-5"
                  >
                    <PlayCircle className="text-brand-light" />
                    <p className="mt-4 font-semibold">{video.title}</p>
                  </a>
                ))}
              </div>
            ) : (
              <div className="mt-7 rounded-lg border border-dashed border-border bg-surface p-8 text-sm text-muted-foreground">
                Os tutoriais serão publicados quando a parceria estiver ativa.
              </div>
            )}
          </div>
        </section>
        <section className="mx-auto max-w-4xl px-5 py-14 lg:px-8">
          <h2 className="font-display text-3xl font-semibold">Perguntas frequentes</h2>
          <div className="mt-7 divide-y divide-border border-y border-border">
            {multiloginPartner.faq.map((item) => (
              <article key={item.question} className="py-5">
                <h3 className="font-semibold">{item.question}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.answer}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
