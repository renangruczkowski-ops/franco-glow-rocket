import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap, ArrowUpRight, MessageCircle } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useSiteSettings } from "@/lib/site-config";
import { whatsappContactHref } from "@/lib/contact-tools";
import banner from "@/assets/mentorias-banner.jpg";
import art2k from "@/assets/mentoria-bm-2k-escala.png";
import artVerificar from "@/assets/mentoria-verificar-bm-massa.png";
import artCadeado from "@/assets/mentoria-recuperar-bm-cadeado.png";
import artInfinitas from "@/assets/mentoria-criar-bms-infinitas.png";

export const Route = createFileRoute("/mentorias")({
  head: () => ({
    meta: [
      { title: "Mentorias e formação | Franco Contingência" },
      { name: "description", content: "Conheça as mentorias Franco e acesse sua área de membros." },
      { property: "og:title", content: "Mentorias | Franco Contingência" },
      {
        property: "og:description",
        content: "Mentorias para operações digitais e área de membros Franco.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Mentorias,
});

/* Conteúdo provisório: a dona envia descrição e pós-compra de cada mentoria depois. */
const featured = [
  {
    name: "Método BM 2K em escala",
    price: "R$ 11.997,00",
    img: art2k,
    description: "",
    afterPurchase: "",
  },
  {
    name: "Método Verificar BM em massa",
    price: "R$ 4.997,00",
    img: artVerificar,
    description: "",
    afterPurchase: "",
  },
  {
    name: "Método recuperar BM com cadeado",
    price: "R$ 997,00",
    img: artCadeado,
    description: "",
    afterPurchase: "",
  },
  {
    name: "Método criar BMS infinitas",
    price: "R$ 997,00",
    img: artInfinitas,
    description: "",
    afterPurchase: "",
  },
];

function MentorshipCard({
  m,
  whatsapp,
}: {
  m: (typeof featured)[number];
  whatsapp: string | null;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="relative aspect-[2/3] w-full cursor-pointer overflow-hidden rounded-2xl border border-border bg-background text-left shadow-lg transition-transform duration-200 hover:-translate-y-1"
        >
          <img
            src={m.img}
            alt={m.name}
            width={768}
            height={1152}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 h-1/2 mentorship-art-fade" />
          <div className="absolute inset-x-0 bottom-0 p-5">
            <h3 className="text-lg font-bold leading-6 mentorship-art-title">{m.name}</h3>
            <span className="mt-3 inline-flex rounded-full border px-3 py-1 text-sm font-bold mentorship-art-price">
              {m.price}
            </span>
          </div>
        </button>
      </DialogTrigger>
      <DialogContent className="feature-dialog max-w-lg rounded-lg p-6 sm:p-8">
        <DialogHeader className="mb-3 border-b border-border pb-6 text-left">
          <DialogTitle className="text-2xl font-bold">{m.name}</DialogTitle>
          <DialogDescription className="mt-2">
            <span className="inline-flex rounded-full border px-3 py-1 text-sm font-bold mentorship-art-price">
              {m.price}
            </span>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5">
          <section>
            <h4 className="text-sm font-semibold text-foreground">Sobre a mentoria</h4>
            <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
              {m.description || "Descrição em breve."}
            </p>
          </section>
          <section>
            <h4 className="text-sm font-semibold text-foreground">Após a compra</h4>
            <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
              {m.afterPurchase || "Em breve: como você recebe o acesso."}
            </p>
          </section>
          {whatsapp ? (
            <Button asChild size="lg" className="gap-2 rounded-lg">
              <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                <MessageCircle />
                Falar no WhatsApp
              </a>
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Mentorias() {
  const whatsapp = whatsappContactHref("atendimento", useSiteSettings());
  return (
    <div className="mentorship-page min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <section className="mentorship-banner relative isolate overflow-hidden border-b border-border">
          <img
            src={banner}
            width={1536}
            height={640}
            alt="Encontro de formação para operações digitais"
            className="absolute inset-0 -z-10 h-full w-full object-cover"
          />
          <div className="relative mx-auto flex max-w-7xl items-center px-5 py-14 sm:py-20 lg:px-8">
            <div className="max-w-lg">
              <p className="flex items-center gap-2 text-sm font-semibold text-primary-foreground">
                <span className="h-0.5 w-7 bg-brand-light" />
                Formação Franco
              </p>
              <h1 className="mt-5 font-display text-5xl font-bold text-primary-foreground sm:text-6xl">
                Mentorias
              </h1>
              <p className="mt-5 max-w-sm text-base leading-7 text-primary-foreground">
                Conhecimento e acompanhamento para sua operação digital.
              </p>
              <Button asChild size="lg" className="mt-8 gap-3 rounded-lg">
                <Link to="/dashboard/mentorias">
                  <GraduationCap />
                  Área de membros
                  <ArrowUpRight />
                </Link>
              </Button>
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-7xl px-5 pt-10 pb-12 sm:pt-12 lg:px-8">
          <h2 className="font-display text-2xl font-semibold sm:text-3xl">Em destaque</h2>
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((m) => (
              <MentorshipCard key={m.name} m={m} whatsapp={whatsapp} />
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
