import { Globe, MoreHorizontal } from "lucide-react";
import type { AssetCategory } from "@/lib/assets.functions";

/** Logos usados só para identificar a categoria do ativo (sem parceria oficial). */
export function GoogleG({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

export function TikTokMark({ className = "" }: { className?: string }) {
  const d =
    "M33.5 6c.6 4.6 3.4 7.7 8 8v5.4c-2.9.2-5.5-.7-8-2.3v10.4c0 9.6-10.4 12.6-14.6 5.7-2.7-4.4-1-12.2 7.8-12.5v5.6c-.7.1-1.4.3-2 .5-1.9.7-3 1.9-2.7 4 .6 4.1 8 5.3 7.4-2.7V6h4.1z";
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d={d} fill="#25F4EE" transform="translate(-1.2 -1)" />
      <path d={d} fill="#FE2C55" transform="translate(1.2 1)" />
      <path d={d} fill="currentColor" />
    </svg>
  );
}

export function FacebookF({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="20" fill="#1877F2" />
      <path
        fill="#fff"
        d="M26.7 38V26.6h3.8l.6-4.5h-4.4v-2.8c0-1.3.4-2.2 2.2-2.2h2.3v-4a31 31 0 0 0-3.4-.2c-3.4 0-5.7 2-5.7 5.8v3.4h-3.8v4.5h3.8V38h4.6z"
      />
    </svg>
  );
}

/** Direcionador de Negócios (Meta Business Suite): maleta azul com alça em infinito. Identificação, sem parceria oficial. */
export function BusinessManagerMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <linearGradient
          id="franco-bm-mark"
          x1="3"
          y1="21"
          x2="21"
          y2="3"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#0064E1" />
          <stop offset="1" stopColor="#00A0F5" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#franco-bm-mark)" />
      <path
        d="M8.2 10.8c0-2.4 1.2-3.7 2.3-3.7 1 0 1.5.9 1.5 1.9s.5 1.8 1.5 1.8c1.1 0 2.3-1.3 2.3-3.7"
        fill="none"
        stroke="#fff"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <rect x="5.4" y="10.8" width="13.2" height="7.8" rx="2.2" fill="#fff" />
      <path d="M10.6 14.7h2.8" stroke="#0064E1" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function AssetLogo({
  category,
  className = "size-6",
}: {
  category: AssetCategory;
  className?: string;
}) {
  switch (category) {
    case "bm":
      return <BusinessManagerMark className={className} />;
    case "perfil":
      return <FacebookF className={className} />;
    case "google":
      return <GoogleG className={className} />;
    case "tiktok":
      return <TikTokMark className={`${className} text-foreground`} />;
    case "proxy":
      return <Globe className={`${className} text-primary`} />;
    default:
      return <MoreHorizontal className={`${className} text-muted-foreground`} />;
  }
}

export const CATEGORY_META: Record<AssetCategory, { label: string; tab: string; badge: string }> = {
  bm: { label: "BMs", tab: "BMs", badge: "BM" },
  perfil: { label: "Perfis", tab: "Perfis", badge: "Perfil" },
  google: { label: "Google Ads", tab: "Google Ads", badge: "Google Ads" },
  tiktok: { label: "TikTok Ads", tab: "TikTok Ads", badge: "TikTok Ads" },
  proxy: { label: "Proxies", tab: "Proxies", badge: "Proxy" },
  outros: { label: "Outros", tab: "Outros", badge: "Outros" },
};
export const CATEGORIES: AssetCategory[] = ["bm", "perfil", "google", "tiktok", "proxy", "outros"];
