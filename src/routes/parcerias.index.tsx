import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ChevronDown,
  ExternalLink,
  Globe,
  Layers3,
  Network,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
  Youtube,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const LAUTH = {
  logo: "https://framerusercontent.com/images/oLlOZnSELWnKfZTiy9z767PPYt8.png",
  sitePreview: "https://framerusercontent.com/assets/Q1pWMbHGBbPUyKO1YpTE5kk.png",
  referral: "http://lauth.io/6MR71?utm_source=vendedordeperfis&utm_medium=franco&utm_campaign=x1",
  site: "https://lauth.io",
  videoId: "8Gb8q5ZLbGY",
  playlist: "PLnv6ye112qTkjUYN2KHMCwHLSh2jY0lrw",
  channel: "https://www.youtube.com/@lauthbrowser/playlists",
};
const playlistUrl = `https://www.youtube.com/watch?v=${LAUTH.videoId}&list=${LAUTH.playlist}`;

export const Route = createFileRoute("/parcerias/")({
  head: () => ({
    meta: [
      { title: "Parcerias | Franco Contingência × Lauth" },
      {
        name: "description",
        content:
          "Lauth, navegador multilogin parceiro da Franco Contingência: vídeo, download, teste e tutoriais.",
      },
      { property: "og:title", content: "Franco Contingência × Lauth Multilogin" },
      {
        property: "og:description",
        content:
          "Conheça o multilogin Lauth, parceiro oficial da Franco: veja como funciona e comece agora.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: LAUTH.sitePreview },
      { name: "twitter:image", content: LAUTH.sitePreview },
    ],
  }),
  component: PartnersPage,
});

const features = [
  {
    icon: ShieldCheck,
    title: "Gerencie acessos",
    text: "Utilize múltiplas contas em um único navegador de forma isolada e segura.",
  },
  {
    icon: Layers3,
    title: "Gerencie projetos",
    text: "Separe contas, projetos e equipes utilizando os recursos de grupos.",
  },
  {
    icon: Users,
    title: "Colabore em equipe",
    text: "Compartilhe contas com sua equipe com permissões personalizadas.",
  },
  {
    icon: Network,
    title: "Proxies inclusos",
    text: "Proxies residenciais integrados ao mesmo sistema.",
  },
];

function Ext({
  href,
  children,
  variant = "default",
  track,
}: {
  href: string;
  children: React.ReactNode;
  variant?: "default" | "outline";
  track: string;
}) {
  return (
    <Button asChild size="lg" variant={variant} className="partner-btn w-full sm:w-auto">
      <a href={href} target="_blank" rel="noopener sponsored" data-track={`partner:lauth:${track}`}>
        {children}
        <ExternalLink className="size-4" />
      </a>
    </Button>
  );
}

function PartnersPage() {
  const [autoplay, setAutoplay] = useState(false);
  useEffect(() => {
    setAutoplay(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main data-track-region="parceria-lauth">
        <section className="page-glow relative overflow-hidden border-b border-border">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 lg:grid-cols-[.9fr_1.1fr] lg:px-8 lg:py-16">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-accent px-3 py-1 text-xs font-semibold uppercase text-brand-light">
                <Sparkles className="size-3.5" />
                Parceiro oficial de multilogin
              </p>
              <div className="mt-6 flex items-center gap-4">
                <img
                  src={LAUTH.logo}
                  alt="Logo Lauth"
                  className="size-14 shrink-0 rounded-xl border border-border bg-surface object-contain p-1.5"
                />
                <h1 className="font-display text-4xl font-semibold sm:text-5xl">
                  Franco <span className="text-brand-light">×</span> Lauth
                </h1>
              </div>
              <p className="mt-5 max-w-xl leading-7 text-muted-foreground">
                Multilogin parceiro da Franco: use várias contas em um único navegador, de forma
                isolada, e organize projetos e equipe.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Ext href={LAUTH.referral} track="referral">
                  <Globe />
                  Acessar Lauth
                </Ext>
                <Ext href={playlistUrl} variant="outline" track="tutorials">
                  <PlayCircle />
                  Ver tutoriais
                </Ext>
              </div>
              <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-lg border border-dashed border-primary/50 bg-accent/60 p-4">
                <Ticket className="size-5 text-brand-light" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase text-brand-light">Cupom Franco</p>
                  <p className="truncate font-display font-semibold">Em breve</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Os botões abrem o site oficial da Lauth em nova aba.
              </p>
            </div>
            <div className="partner-frame overflow-hidden rounded-xl border border-primary/40 bg-surface shadow-2xl">
              <div className="flex items-center gap-1.5 border-b border-border px-3 py-2">
                <span className="size-2.5 rounded-full bg-destructive/70" />
                <span className="size-2.5 rounded-full bg-warning/70" />
                <span className="size-2.5 rounded-full bg-success/70" />
                <span className="ml-2 truncate text-xs text-muted-foreground">
                  Como funciona a Lauth
                </span>
              </div>
              <div className="aspect-video">
                <iframe
                  className="size-full"
                  src={`https://www.youtube-nocookie.com/embed/${LAUTH.videoId}?autoplay=${autoplay ? 1 : 0}&mute=1&loop=1&playlist=${LAUTH.videoId}&controls=1&rel=0&modestbranding=1`}
                  title="Como funciona a Lauth"
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                  loading="lazy"
                />
              </div>
            </div>
          </div>
          <a
            href="#conteudos"
            className="mx-auto mb-6 flex w-fit flex-col items-center text-xs text-muted-foreground transition-colors hover:text-brand-light"
          >
            Conteúdos
            <ChevronDown className="partner-bounce size-5" />
          </a>
        </section>

        <section id="conteudos" className="mx-auto max-w-7xl px-5 py-14 lg:px-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, text }) => (
              <article
                key={title}
                className="partner-card rounded-lg border border-border bg-surface p-6"
              >
                <Icon className="size-6 text-brand-light" />
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </article>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Fonte: site oficial lauth.io.</p>
        </section>

        <section className="border-y border-border bg-background-secondary py-14">
          <div className="mx-auto grid max-w-7xl gap-8 px-5 lg:grid-cols-[1.3fr_.7fr] lg:px-8">
            <div className="min-w-0">
              <h2 className="font-display text-3xl font-semibold">Aprenda a usar</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Playlist oficial da Lauth no YouTube.
              </p>
              <div className="mt-6 aspect-video overflow-hidden rounded-xl border border-border bg-surface">
                <iframe
                  className="size-full"
                  src={`https://www.youtube-nocookie.com/embed/videoseries?list=${LAUTH.playlist}`}
                  title="Playlist de tutoriais Lauth"
                  allow="encrypted-media; picture-in-picture"
                  allowFullScreen
                  loading="lazy"
                />
              </div>
            </div>
            <div className="flex flex-col gap-3 lg:pt-16">
              <Ext href={LAUTH.channel} variant="outline" track="channel">
                <Youtube />
                Canal da Lauth
              </Ext>
              <Ext href={LAUTH.referral} track="access">
                <Globe />
                Acessar Lauth
              </Ext>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-14 lg:px-8">
          <h2 className="font-display text-3xl font-semibold">Conheça o site</h2>
          <a
            href={LAUTH.referral}
            target="_blank"
            rel="noopener sponsored"
            className="partner-card mt-6 block overflow-hidden rounded-xl border border-border bg-surface"
          >
            <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs text-muted-foreground">
              <Globe className="size-3.5" />
              <span className="truncate">lauth.io</span>
            </div>
            <img
              src={LAUTH.sitePreview}
              alt="Prévia do site da Lauth"
              className="h-auto w-full object-cover"
              loading="lazy"
            />
          </a>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
