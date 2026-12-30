import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getPublicSiteSettings } from "@/lib/site-settings.functions";
import { multiloginPartner, platformLinks } from "@/lib/platform-links";

/** Chaves editáveis no Admin (Configurações → Textos e links). */
const linkKeys = {
  instagram: "social.instagram",
  youtube: "social.youtube",
  whatsapp: "support.whatsapp",
  community: "community.url",
  bmsNotionEmbed: "bms.notion_embed",
  bmsNotionPublic: "bms.notion_public",
} as const;

export type SiteLinks = Record<keyof typeof linkKeys, string>;

export const siteSettingsQueryOptions = queryOptions({
  queryKey: ["public-site-settings"],
  staleTime: 60 * 1000,
  queryFn: () => getPublicSiteSettings(),
});

export function useSiteSettings() {
  const { data } = useQuery(siteSettingsQueryOptions);
  return data ?? {};
}

/** Texto do site: valor salvo no Admin ou, se vazio/indisponível, o texto atual. */
export function siteText(settings: Record<string, string>, key: string, fallback: string) {
  const value = settings[key];
  return value && value.trim() ? value : fallback;
}

export function useSiteLinks(): SiteLinks {
  const settings = useSiteSettings();
  const links = { ...platformLinks } as SiteLinks;
  for (const [name, key] of Object.entries(linkKeys)) {
    const value = settings[key];
    if (typeof value === "string") links[name as keyof SiteLinks] = value;
  }
  return links;
}

export function useSiteText(key: string, fallback: string) {
  const settings = useSiteSettings();
  const value = settings[key];
  return value && value.trim() ? value : fallback;
}

export type PartnerContent = {
  active: boolean;
  name: string;
  eyebrow: string;
  headline: string;
  description: string;
  coupon: string;
  partnerUrl: string;
  bannerUrl: string;
  benefits: string[];
  tutorialVideos: Array<{ title: string; url: string }>;
  faq: Array<{ question: string; answer: string }>;
};

function asArray<T>(value: unknown, fallback: T[]): T[] {
  return Array.isArray(value) && value.length > 0 ? (value as T[]) : fallback;
}

/** Conteúdo do parceiro publicado pelo Admin, com o texto atual como reserva. */
export function usePartner(slug: string): PartnerContent {
  const { data } = useQuery({
    queryKey: ["public-partner", slug],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data: row } = await supabase
        .from("partners")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();
      return row;
    },
  });
  const base = multiloginPartner;
  if (!data)
    return {
      ...base,
      benefits: [...base.benefits],
      tutorialVideos: [...base.tutorialVideos],
      faq: base.faq.map((item) => ({ ...item })),
    };
  return {
    active: data.status === "active",
    name: data.name || base.name,
    eyebrow: data.eyebrow || base.eyebrow,
    headline: data.headline || base.headline,
    description: data.description || base.description,
    coupon: data.coupon ?? "",
    partnerUrl: data.partner_url ?? "",
    bannerUrl: data.banner_url ?? "",
    benefits: asArray<string>(data.benefits, [...base.benefits]),
    tutorialVideos: asArray<{ title: string; url: string }>(data.tutorial_videos, []),
    faq: asArray<{ question: string; answer: string }>(
      data.faq,
      base.faq.map((item) => ({ ...item })),
    ),
  };
}
