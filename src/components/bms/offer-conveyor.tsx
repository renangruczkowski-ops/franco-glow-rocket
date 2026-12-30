import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import useEmblaCarousel from "embla-carousel-react";
import AutoScroll from "embla-carousel-auto-scroll";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { offerScrollSpeed, type OfferCarouselSettings } from "@/lib/offer-carousel";

export function OfferConveyor({
  children,
  settings,
  controls,
}: {
  children: ReactNode;
  settings: OfferCarouselSettings;
  controls?: boolean;
}) {
  const [reduced, setReduced] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const plugin = useMemo(
    () =>
      AutoScroll({
        active: settings.enabled && settings.speed > 0 && !reduced,
        speed: offerScrollSpeed(settings),
        direction: settings.direction,
        playOnInit: true,
        startDelay: 0,
        stopOnInteraction: false,
        stopOnMouseEnter: settings.pauseOnHover,
        stopOnFocusIn: true,
      }),
    [settings.enabled, settings.speed, settings.direction, settings.pauseOnHover, reduced],
  );
  const [viewport, api] = useEmblaCarousel({ loop: true, align: "start", dragFree: true }, [
    plugin,
  ]);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!api || !root.current) return;
    let visible = true;
    const sync = () => {
      const dialog = document.querySelector('[role="dialog"]');
      if (
        document.hidden ||
        !visible ||
        reduced ||
        !settings.enabled ||
        settings.speed === 0 ||
        dialog
      )
        plugin.stop();
      // Pausa no hover desativada por pedido da dona: o mouse não para o carrossel.
      else if (!root.current?.contains(document.activeElement)) plugin.play(0);
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true });
    const intersection = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? false;
      sync();
    });
    intersection.observe(root.current);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [api, plugin, reduced, settings]);
  const scroll = (direction: number) => {
    plugin.stop();
    if (!api) return;
    const resume = () => {
      api.off("settle", resume);
      if (
        !reduced &&
        settings.enabled &&
        settings.speed > 0 &&
        !root.current?.contains(document.activeElement)
      )
        plugin.play(0);
    };
    api.on("settle", resume);
    if (direction > 0) api.scrollNext();
    else api.scrollPrev();
  };
  return (
    <div ref={root} className="offer-conveyor relative">
      <div ref={viewport} className="overflow-hidden" aria-roledescription="carrossel">
        <div className="daily-track flex touch-pan-y">{children}</div>
      </div>
      {controls && (
        <>
          <Button
            variant="outline"
            size="icon"
            className="daily-arrow daily-arrow-side left-0"
            aria-label="Anteriores"
            onClick={() => scroll(-1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="daily-arrow daily-arrow-side right-0"
            aria-label="Próximas"
            onClick={() => scroll(1)}
          >
            <ChevronRight />
          </Button>
        </>
      )}
    </div>
  );
}
