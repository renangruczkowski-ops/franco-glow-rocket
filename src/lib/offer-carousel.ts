import { z } from "zod";
export const OFFER_CAROUSEL_KEY = "appearance.offer_carousel";
export const offerCarouselSchema = z.object({
  enabled: z.boolean(),
  speed: z.number().int().min(0).max(100),
  direction: z.enum(["forward", "backward"]),
  pauseOnHover: z.boolean(),
});
export type OfferCarouselSettings = z.infer<typeof offerCarouselSchema>;
export const DEFAULT_OFFER_CAROUSEL: OfferCarouselSettings = {
  enabled: true,
  speed: 18,
  direction: "forward",
  pauseOnHover: false,
};
export function parseOfferCarousel(value?: string): OfferCarouselSettings {
  try {
    const result = offerCarouselSchema.safeParse(JSON.parse(value ?? "null"));
    return result.success ? result.data : DEFAULT_OFFER_CAROUSEL;
  } catch {
    return DEFAULT_OFFER_CAROUSEL;
  }
}
/** Embla's fixed simulation step is 60Hz, independent of rendering refresh rate. */
export function offerScrollSpeed(settings: OfferCarouselSettings) {
  return settings.enabled ? settings.speed / 60 : 0;
}
