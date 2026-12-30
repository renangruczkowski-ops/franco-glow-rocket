import { type ComponentType } from "react";
import { Bot } from "lucide-react";
import {
  BusinessManagerMark,
  FacebookF,
  GoogleG,
  TikTokMark,
} from "@/components/assets/asset-logos";
import { WhatsAppMark } from "@/components/bms/bm-premium";

/** Logo do Instagram em degradê oficial. Identificação de plataforma, sem parceria oficial. */
export function InstagramMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="franco-ig" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FEDA75" />
          <stop offset="0.35" stopColor="#FA7E1E" />
          <stop offset="0.65" stopColor="#D62976" />
          <stop offset="1" stopColor="#962FBF" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#franco-ig)" />
      <circle cx="12" cy="12" r="4.7" fill="none" stroke="#fff" strokeWidth="1.9" />
      <circle cx="17.4" cy="6.6" r="1.3" fill="#fff" />
    </svg>
  );
}

/** Páginas do Facebook (duas folhas): usado em "Páginas antigas". */
export function PagesMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect
        x="7.5"
        y="3"
        width="12.5"
        height="14.5"
        rx="2.4"
        fill="none"
        stroke="#4267B2"
        strokeWidth="1.5"
        opacity="0.55"
      />
      <rect x="4" y="6.5" width="12.5" height="14.5" rx="2.4" fill="#4267B2" />
      <path
        d="M7.3 11h6M7.3 14h6M7.3 17h3.6"
        stroke="#fff"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type PlatformVisual = {
  /** Logo de marca; null = sem logo conhecida, mantém o ícone neutro. */
  mark: ComponentType<{ className?: string }> | null;
  /** Cor extra que o logo precisa para aparecer (ex.: TikTok usa currentColor). */
  markClass: string;
  /** Contorno do quadro do logo, na cor oficial da plataforma. */
  chip: string;
  /** Borda e brilho do card da plataforma. */
  card: string;
};

const NEUTRAL: PlatformVisual = {
  mark: null,
  markClass: "",
  chip: "border-border bg-background-secondary",
  card: "border-border hover:border-primary/45",
};

/** Perfis do Facebook. A categoria "Facebook BM" troca esta logo pelo Direcionador de Negócios. */
const FACEBOOK: PlatformVisual = {
  mark: FacebookF,
  markClass: "",
  chip: "border-platform-facebook/70 bg-platform-facebook/10",
  card: "border-platform-facebook/25 hover:border-platform-facebook/70 hover:shadow-[0_0_34px_-16px_var(--platform-facebook)]",
};

/** Cada plataforma aparece com contorno na cor da própria marca. */
const PLATFORMS: Record<string, PlatformVisual> = {
  ferramentas: { ...NEUTRAL, mark: Bot, markClass: "text-brand-light" },
  "ferramentas-automacao": { ...NEUTRAL, mark: Bot, markClass: "text-brand-light" },
  facebook: FACEBOOK,
  instagram: {
    mark: InstagramMark,
    markClass: "",
    chip: "border-platform-instagram/70 bg-platform-instagram/10",
    card: "border-platform-instagram/25 hover:border-platform-instagram/70 hover:shadow-[0_0_34px_-16px_var(--platform-instagram)]",
  },
  google: {
    mark: GoogleG,
    markClass: "",
    chip: "border-platform-google/70 bg-platform-google/10",
    card: "border-platform-google/25 hover:border-platform-google/70 hover:shadow-[0_0_34px_-16px_var(--platform-google)]",
  },
  tiktok: {
    mark: TikTokMark,
    markClass: "text-foreground",
    chip: "border-platform-tiktok/70 bg-platform-tiktok/10",
    card: "border-platform-tiktok/25 hover:border-platform-tiktok/70 hover:shadow-[0_0_34px_-16px_var(--platform-tiktok)]",
  },
  "tiktok-shop": {
    mark: TikTokMark,
    markClass: "text-foreground",
    chip: "border-platform-tiktok/70 bg-platform-tiktok/10",
    card: "border-platform-tiktok/25 hover:border-platform-tiktok/70 hover:shadow-[0_0_34px_-16px_var(--platform-tiktok)]",
  },
  whatsapp: {
    mark: WhatsAppMark,
    markClass: "",
    chip: "border-platform-whatsapp/70 bg-platform-whatsapp/10",
    card: "border-platform-whatsapp/25 hover:border-platform-whatsapp/70 hover:shadow-[0_0_34px_-16px_var(--platform-whatsapp)]",
  },
  paginas: {
    mark: PagesMark,
    markClass: "",
    chip: "border-platform-pages/70 bg-platform-pages/10",
    card: "border-platform-pages/25 hover:border-platform-pages/70 hover:shadow-[0_0_34px_-16px_var(--platform-pages)]",
  },
};

/**
 * Logo da categoria. A categoria "Facebook BM" usa o Direcionador de Negócios,
 * porque é ali que ficam as BMs; os demais seguem a marca da plataforma.
 */
const CATEGORY_OVERRIDES: Record<string, PlatformVisual> = {
  facebook: { ...FACEBOOK, mark: BusinessManagerMark },
};

export function categoryVisual(slug: string | null | undefined): PlatformVisual {
  return (slug && CATEGORY_OVERRIDES[slug]) || platformVisual(slug);
}

export function platformVisual(slug: string | null | undefined): PlatformVisual {
  return (slug && PLATFORMS[slug]) || NEUTRAL;
}
