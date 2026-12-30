import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BadgePercent, ShoppingBag, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { trackEvent } from "@/lib/analytics";
import { sectionForHref, useSectionVisibility } from "@/lib/section-visibility";
import { useViewAsUserId } from "@/lib/view-mode";
import { useStorefrontView } from "@/lib/use-storefront-view";

const fallback = [
  {
    id: "catalog",
    eyebrow: "Área do cliente",
    title: "Encontre o próximo ativo da sua operação",
    description: "Acesse o catálogo completo e consulte as opções disponíveis.",
    cta_label: "Abrir catálogo",
  },
];

export function MemberPromoHero() {
  const viewAs = useViewAsUserId();
  const portal = useCustomerPortal(!viewAs);
  const view = useStorefrontView();
  const data = viewAs ? view.data : portal.data;
  const isLoading = viewAs ? view.isPending : portal.isLoading;
  const [slide, setSlide] = useState(0);
  const now = Date.now();
  const scheduled = (data?.banners ?? []).filter(
    (b) =>
      b.active &&
      (!b.starts_at || new Date(b.starts_at).getTime() <= now) &&
      (!b.ends_at || new Date(b.ends_at).getTime() > now),
  );
  const { isVisible, loading: visLoading } = useSectionVisibility();
  const allowed = scheduled.filter((b) => {
    const key = sectionForHref((b as { destination?: string | null }).destination || "/loja");
    return !key || isVisible(key);
  });
  const banners = allowed.length ? allowed : isVisible("loja") ? fallback : [];
  useEffect(() => {
    const timer = window.setInterval(
      () => setSlide((current) => (current + 1) % banners.length),
      9000,
    );
    return () => window.clearInterval(timer);
  }, [banners.length]);
  const currentBanner = banners[slide];
  const currentBannerId = currentBanner ? String(currentBanner.id) : null;
  const currentBannerTitle = currentBanner?.title;
  useEffect(() => {
    if (currentBannerId)
      trackEvent("banner_view", {
        entityType: "banner",
        entityId: currentBannerId,
        metadata: { title: currentBannerTitle ?? "" },
      });
  }, [currentBannerId, currentBannerTitle]);
  if (isLoading || visLoading)
    return (
      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-5 py-12 lg:px-8">
          <Skeleton className="h-80 w-full rounded-lg" />
        </div>
      </section>
    );
  const banner = banners[slide] ?? banners[0];
  if (!banner)
    return (
      <section className="border-b border-border bg-background-secondary">
        <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
          <div className="rounded-lg border border-border bg-surface p-7 sm:p-10">
            <p className="text-xs font-semibold uppercase text-brand-light">Área do cliente</p>
            <h1 className="mt-3 font-display text-3xl font-semibold">Bem-vindo de volta</h1>
            <Button asChild variant="outline" className="mt-6">
              <Link to="/dashboard">
                <BadgePercent />
                Meu painel
              </Link>
            </Button>
          </div>
        </div>
      </section>
    );
  return (
    <section className="border-b border-border bg-background-secondary">
      <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
        <div className="relative min-h-80 overflow-hidden rounded-lg border border-primary/30 bg-surface p-7 sm:p-10 lg:p-12">
          <div className="absolute inset-y-0 right-0 hidden w-2/5 bg-[linear-gradient(135deg,transparent,var(--accent))] sm:block" />
          <div
            key={banner.id}
            className="relative z-10 flex min-h-60 animate-in fade-in slide-in-from-right-full duration-700 ease-out flex-col justify-center"
          >
            <p className="flex items-center gap-2 text-xs font-semibold uppercase text-brand-light">
              <Sparkles className="size-4" />
              {banner.eyebrow}
            </p>
            <h1 className="mt-4 max-w-2xl font-display text-3xl font-semibold sm:text-5xl">
              {banner.title}
            </h1>
            <p className="mt-4 max-w-xl leading-7 text-muted-foreground">{banner.description}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild>
                <a
                  href={(banner as { destination?: string | null }).destination || "/loja"}
                  onClick={() =>
                    trackEvent("banner_click", {
                      entityType: "banner",
                      entityId: String(banner.id),
                      metadata: { title: banner.title },
                    })
                  }
                >
                  <ShoppingBag />
                  {banner.cta_label}
                  <ArrowRight />
                </a>
              </Button>
              <Button asChild variant="outline">
                <Link to="/dashboard">
                  <BadgePercent />
                  Meu painel
                </Link>
              </Button>
            </div>
          </div>
          <div className="absolute bottom-5 left-7 right-7 z-20 flex gap-2">
            {banners.map((item, index) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Mostrar ${item.title}`}
                onClick={() => setSlide(index)}
                className={`h-1 flex-1 rounded-full ${index === slide ? "brand-gradient" : "bg-border"}`}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
