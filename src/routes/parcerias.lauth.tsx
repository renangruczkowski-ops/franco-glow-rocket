import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  PlayCircle,
  ShoppingCart,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/parcerias/lauth")({
  head: () => ({
    meta: [
      { title: "Lauth | Parcerias Franco Contingência" },
      {
        name: "description",
        content:
          "Parceria Franco Contingência e Lauth: download, teste gratuito, compra e tutoriais oficiais.",
      },
      { property: "og:title", content: "Lauth | Parcerias Franco" },
      {
        property: "og:description",
        content: "Acesse download, teste gratuito, compra e videoaulas da Lauth.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LauthPage,
});

type Video = { title: string; url: string; description?: string; topic?: string };
const httpsOnly = (u: unknown) =>
  typeof u === "string" && /^https:\/\/[^\s<>"]+$/.test(u) ? u : "";

/** Converte link do YouTube/Vimeo em endereço de incorporação oficial; outros ficam como link externo. */
function embedUrl(url: string) {
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

/** Espaços pendentes só aparecem no preview, nunca no site publicado. */
function useIsPreview() {
  const [p, setP] = useState(false);
  useEffect(() => {
    const h = window.location.hostname;
    setP(h === "localhost" || h.startsWith("id-preview--") || h.endsWith("-dev.lovable.app"));
  }, []);
  return p;
}

function Pending({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-warning/60 bg-warning/5 p-4 text-sm text-warning">
      Pendente (visível só no preview): {children}
    </div>
  );
}

function LauthPage() {
  const preview = useIsPreview();
  const { data: row } = useQuery({
    queryKey: ["public-partner", "lauth"],
    staleTime: 60_000,
    queryFn: async () =>
      (await supabase.from("partners").select("*").eq("slug", "lauth").maybeSingle())
        .data as Record<string, unknown> | null,
  });
  const active = row?.["status"] === "active";
  const links = {
    download: httpsOnly(row?.["download_url"]),
    trial: httpsOnly(row?.["trial_url"]),
    buy: httpsOnly(row?.["buy_url"]),
  };
  const logo = httpsOnly(row?.["logo_url"]);
  const previewImg = httpsOnly(row?.["banner_url"]);
  const site = httpsOnly(row?.["partner_url"]);
  const headline = (row?.["headline"] as string) || "";
  const description = (row?.["description"] as string) || "";
  const coupon = (row?.["coupon"] as string) || "";
  const videos = (
    Array.isArray(row?.["tutorial_videos"]) ? (row!["tutorial_videos"] as Video[]) : []
  ).filter((v) => v && v.title && httpsOnly(v.url));
  const topics = [...new Set(videos.map((v) => v.topic || "Geral"))];
  const showContent = active || preview;

  const actions = [
    {
      key: "download",
      label: "Baixar aplicativo",
      icon: Download,
      href: links.download,
      variant: "default" as const,
    },
    {
      key: "trial",
      label: "Teste gratuito",
      icon: Sparkles,
      href: links.trial,
      variant: "outline" as const,
    },
    {
      key: "buy",
      label: "Comprar",
      icon: ShoppingCart,
      href: links.buy,
      variant: "outline" as const,
    },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main data-track-region="parceria-lauth">
        <section className="page-glow overflow-hidden border-b border-border">
          <div className="mx-auto max-w-7xl px-5 py-14 lg:px-8">
            <p className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-accent px-3 py-1 text-xs font-semibold uppercase text-brand-light">
              Parceria Franco × Lauth
            </p>
            <div className="mt-6 flex items-center gap-4">
              {logo ? (
                <img src={logo} alt="Logo Lauth" className="h-14 w-auto object-contain" />
              ) : (
                preview && <Pending>logo oficial da Lauth</Pending>
              )}
              <h1 className="font-display text-4xl font-semibold sm:text-6xl">Lauth</h1>
            </div>
            {!showContent && (
              <p className="mt-5 max-w-2xl text-muted-foreground">
                Parceria em preparação. Em breve você encontrará aqui o acesso oficial à Lauth.
              </p>
            )}
            {showContent &&
              (headline ? (
                <h2 className="mt-4 max-w-3xl font-display text-2xl font-semibold">{headline}</h2>
              ) : (
                preview && (
                  <div className="mt-4 max-w-xl">
                    <Pending>apresentação curta oficial</Pending>
                  </div>
                )
              ))}
            {showContent && (
              <>
                <div className="mt-8 flex flex-wrap gap-3">
                  {actions.map(({ key, label, icon: Icon, href, variant }) =>
                    href ? (
                      <Button key={key} asChild size="lg" variant={variant}>
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener sponsored"
                          data-track={`partner:lauth:${key}`}
                          data-track-event="partner_click"
                          aria-label={`${label} (abre o site da Lauth em nova aba)`}
                        >
                          <Icon />
                          {label}
                          <ExternalLink className="size-4" />
                        </a>
                      </Button>
                    ) : (
                      <Button
                        key={key}
                        size="lg"
                        variant={variant}
                        disabled
                        aria-disabled="true"
                        title="Link oficial ainda não configurado"
                      >
                        <Icon />
                        {label}
                      </Button>
                    ),
                  )}
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  Conteúdo de parceria. Os botões levam ao site oficial da Lauth, fora do Site
                  Franco.
                </p>
                {coupon && (
                  <p className="mt-3 text-sm">
                    Cupom da parceria: <strong className="font-display">{coupon}</strong>
                  </p>
                )}
                {preview && actions.some((a) => !a.href) && (
                  <div className="mt-4 max-w-xl">
                    <Pending>
                      links oficiais de{" "}
                      {actions
                        .filter((a) => !a.href)
                        .map((a) => a.label.toLowerCase())
                        .join(", ")}{" "}
                      e o código de afiliação
                    </Pending>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {showContent && (
          <section className="mx-auto grid max-w-7xl gap-10 px-5 py-14 lg:grid-cols-[1.2fr_.8fr] lg:px-8">
            <div className="overflow-hidden rounded-lg border border-border bg-surface">
              {previewImg ? (
                <img
                  src={previewImg}
                  alt="Prévia do aplicativo Lauth"
                  className="h-auto w-full object-contain"
                  loading="lazy"
                />
              ) : preview ? (
                <div className="p-6">
                  <Pending>imagem autorizada do site ou aplicativo da Lauth</Pending>
                </div>
              ) : null}
            </div>
            <div>
              <h2 className="font-display text-3xl font-semibold">Sobre a Lauth</h2>
              {description ? (
                <p className="mt-4 whitespace-pre-line leading-7 text-muted-foreground">
                  {description}
                </p>
              ) : (
                preview && (
                  <div className="mt-4">
                    <Pending>texto explicativo dos materiais oficiais</Pending>
                  </div>
                )
              )}
              {site && (
                <Button asChild variant="outline" className="mt-6">
                  <a
                    href={site}
                    target="_blank"
                    rel="noopener sponsored"
                    data-track="partner:lauth:site"
                    data-track-event="partner_click"
                  >
                    Conhecer a Lauth
                    <ExternalLink />
                  </a>
                </Button>
              )}
            </div>
          </section>
        )}

        {showContent && (
          <section className="border-y border-border bg-background-secondary py-14">
            <div className="mx-auto max-w-7xl px-5 lg:px-8">
              <h2 className="font-display text-3xl font-semibold">Videoaulas e tutoriais</h2>
              {videos.length === 0 && preview && (
                <div className="mt-6">
                  <Pending>videoaulas oficiais com título, descrição e assunto</Pending>
                </div>
              )}
              {topics.map((topic) => (
                <div key={topic} className="mt-8">
                  {topics.length > 1 && <h3 className="font-semibold text-brand-light">{topic}</h3>}
                  <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {videos
                      .filter((v) => (v.topic || "Geral") === topic)
                      .map((v) => {
                        const embed = embedUrl(v.url);
                        return (
                          <article
                            key={v.url}
                            className="overflow-hidden rounded-lg border border-border bg-surface"
                          >
                            {embed && (
                              <div className="aspect-video">
                                <iframe
                                  src={embed}
                                  title={v.title}
                                  loading="lazy"
                                  className="h-full w-full"
                                  allow="encrypted-media; picture-in-picture"
                                  allowFullScreen
                                />
                              </div>
                            )}
                            <div className="p-5">
                              <p className="font-semibold">{v.title}</p>
                              {v.description && (
                                <p className="mt-2 text-sm text-muted-foreground">
                                  {v.description}
                                </p>
                              )}
                              <a
                                href={v.url}
                                target="_blank"
                                rel="noopener"
                                data-track="partner:lauth:tutorial"
                                data-track-event="partner_click"
                                className="mt-3 inline-flex items-center gap-2 text-sm text-brand-light underline-offset-4 hover:underline"
                              >
                                <PlayCircle className="size-4" />
                                Abrir tutorial
                              </a>
                            </div>
                          </article>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
          <Button asChild variant="ghost">
            <Link to="/parcerias">
              <ArrowLeft />
              Todas as parcerias
            </Link>
          </Button>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
