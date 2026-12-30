import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Save, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { QueryErrorState } from "@/components/query-state";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Skeleton } from "@/components/ui/skeleton";
import { listSettings, saveSetting } from "@/lib/admin-records.functions";
import { getPublicBmStock } from "@/lib/bm-stock.functions";
import { selectDailyOffers } from "@/lib/daily-offers";
import {
  OFFER_CAROUSEL_KEY,
  parseOfferCarousel,
  type OfferCarouselSettings,
} from "@/lib/offer-carousel";
import { OfferConveyor } from "@/components/bms/offer-conveyor";
import { BmPremiumCard } from "@/components/bms/bm-premium";

export const Route = createFileRoute("/_admin/admin/aparencia-ofertas")({
  head: () => ({
    meta: [
      { title: "Destaques de Ofertas | Aparência · Admin Franco" },
      {
        name: "description",
        content: "Controle do movimento dos destaques de ofertas da Franco Contingência.",
      },
      { property: "og:title", content: "Destaques de Ofertas | Admin Franco" },
      { property: "og:description", content: "Configurações do carrossel de ofertas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OfferAppearance,
});
function OfferAppearance() {
  const read = useServerFn(listSettings),
    save = useServerFn(saveSetting),
    stock = useServerFn(getPublicBmStock);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-offer-carousel"], queryFn: () => read() });
  const bms = useQuery({ queryKey: ["bm-stock"], queryFn: () => stock() });
  const [draft, setDraft] = useState<OfferCarouselSettings | null>(null);
  const stored = q.data?.find((row) => row.key === OFFER_CAROUSEL_KEY)?.value;
  const settings = draft ?? parseOfferCarousel(typeof stored === "string" ? stored : undefined);
  const change = (patch: Partial<OfferCarouselSettings>) => setDraft({ ...settings, ...patch });
  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          key: OFFER_CAROUSEL_KEY,
          value: JSON.stringify(settings),
          group: "aparencia",
          label: "Configurações do Carrossel de Ofertas",
          isPublic: true,
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-offer-carousel"] }),
        qc.invalidateQueries({ queryKey: ["public-site-settings"] }),
      ]);
      setDraft(null);
      toast.success("Configurações salvas.");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const offers = selectDailyOffers(bms.data ?? []);
  return (
    <AdminSection
      icon={SlidersHorizontal}
      eyebrow="Aparência"
      title="Destaques de Ofertas"
      description=""
    >
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <QueryErrorState
          error={q.error}
          what="as configurações"
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        />
      ) : (
        <>
          <form
            className="grid gap-6 border-b border-border pb-6"
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate();
            }}
          >
            <h2 className="text-lg font-bold">Configurações do Carrossel</h2>
            <label className="flex items-center justify-between gap-4">
              <span>Ativar movimento automático</span>
              <Switch
                checked={settings.enabled}
                onCheckedChange={(enabled) => change({ enabled })}
                aria-label="Ativar movimento automático"
              />
            </label>
            <div className="grid gap-3">
              <label id="offer-speed" className="flex justify-between gap-4">
                <span>Velocidade</span>
                <strong className="tabular-nums">{settings.speed}</strong>
              </label>
              <Slider
                aria-labelledby="offer-speed"
                min={0}
                max={100}
                step={1}
                value={[settings.speed]}
                onValueChange={(values) => change({ speed: values[0] ?? 0 })}
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Parado</span>
                <span>Rápido</span>
              </div>
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Direção do movimento</legend>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={settings.direction === "forward" ? "default" : "outline"}
                  aria-pressed={settings.direction === "forward"}
                  onClick={() => change({ direction: "forward" })}
                >
                  <ArrowLeft />
                  Direita para esquerda
                </Button>
                <Button
                  type="button"
                  variant={settings.direction === "backward" ? "default" : "outline"}
                  aria-pressed={settings.direction === "backward"}
                  onClick={() => change({ direction: "backward" })}
                >
                  <ArrowRight />
                  Esquerda para direita
                </Button>
              </div>
            </fieldset>
            <label className="flex items-center justify-between gap-4">
              <span>Pausar ao passar o mouse</span>
              <Switch
                checked={settings.pauseOnHover}
                onCheckedChange={(pauseOnHover) => change({ pauseOnHover })}
                aria-label="Pausar ao passar o mouse"
              />
            </label>
            <Button type="submit" className="w-fit" disabled={mutation.isPending}>
              <Save />
              {mutation.isPending ? "Salvando…" : "Salvar configurações"}
            </Button>
          </form>
          <h2 className="mt-6 text-lg font-bold">Pré-visualização</h2>
          {bms.isError ? (
            <QueryErrorState
              error={bms.error}
              what="os ativos"
              onRetry={() => void bms.refetch()}
              retrying={bms.isFetching}
            />
          ) : bms.isPending ? (
            <Skeleton className="mt-4 h-64" />
          ) : offers.length ? (
            <div className="daily-offers">
              <OfferConveyor settings={settings} controls>
                {offers.map((item) => (
                  <div key={item.id} className="daily-slide">
                    <BmPremiumCard item={item} offer />
                  </div>
                ))}
              </OfferConveyor>
            </div>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">Nenhuma oferta disponível.</p>
          )}
        </>
      )}
    </AdminSection>
  );
}
