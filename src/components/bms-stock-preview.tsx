import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, ExternalLink, MessageCircle, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPublicBmStock } from "@/lib/bm-stock.functions";
import { DailyOffers } from "@/components/bms/stock-burn";
import { useSiteLinks } from "@/lib/site-config";
import bmsBannerAsset from "@/assets/banner_bms_com_gastos_wide.png.asset.json";

export function BmsStockPreview({ native = false }: { native?: boolean }) {
  const platformLinks = useSiteLinks();
  const fetchStock = useServerFn(getPublicBmStock);
  const { data: items = [] } = useQuery({
    queryKey: ["bm-stock"],
    queryFn: () => fetchStock(),
    staleTime: 60 * 1000,
  });
  return (
    <section className="border-t border-border bg-background-secondary py-14">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <div className="mb-6 min-w-0">
          <DailyOffers items={items} />
        </div>
        <div className="grid overflow-hidden rounded-lg border border-border bg-surface lg:grid-cols-[1.25fr_.75fr]">
          <div className="relative flex min-h-[280px] min-w-0 flex-col border-b border-border lg:border-b-0 lg:border-r">
            <img
              src={bmsBannerAsset.url}
              alt="BMS com Gastos — histórico real de gastos em anúncios"
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="relative mt-auto bg-gradient-to-t from-background/90 to-transparent p-7 pt-16 lg:p-9 lg:pt-20">
              <Button asChild>
                <Link to={native ? "/bms-com-gastos" : "/bms-notion"}>
                  Ver estoque completo
                  <ArrowRight />
                </Link>
              </Button>
            </div>
          </div>
          <div className="grid divide-y divide-border">
            <ExternalCard
              href={platformLinks.community}
              icon={Users}
              title="Comunidade de Ativos"
              text="Acompanhe novidades e oportunidades."
            />
            <ExternalCard
              href={platformLinks.whatsapp}
              icon={MessageCircle}
              title="Canal de Atendimento"
              text="Fale com a equipe Franco."
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function ExternalCard({
  href,
  icon: Icon,
  title,
  text,
}: {
  href: string;
  icon: typeof Users;
  title: string;
  text: string;
}) {
  const content = (
    <>
      <div className="flex size-10 items-center justify-center rounded-md bg-accent text-brand-light">
        <Icon className="size-5" />
      </div>
      <div className="mt-5 flex items-center gap-2">
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        {href && <ExternalLink className="size-4 text-muted-foreground" />}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      <p className="mt-5 text-xs font-semibold text-brand-light">
        {href ? "Acessar canal" : "Em breve"}
      </p>
    </>
  );
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="p-7 transition-colors hover:bg-surface-hover"
    >
      {content}
    </a>
  ) : (
    <div className="p-7">{content}</div>
  );
}
