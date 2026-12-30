import { describe, expect, it } from "vitest";
import {
  DEFAULT_OFFER_CAROUSEL,
  offerCarouselSchema,
  offerScrollSpeed,
  parseOfferCarousel,
} from "./offer-carousel";
describe("offer carousel settings", () => {
  it("defaults to continuous forward motion at 18 pixels per second without pausing on hover", () => {
    expect(parseOfferCarousel()).toEqual({
      enabled: true,
      speed: 18,
      direction: "forward",
      pauseOnHover: false,
    });
    expect(offerScrollSpeed(DEFAULT_OFFER_CAROUSEL) * 60).toBe(18);
  });
  it("stops at zero and when disabled", () => {
    expect(offerScrollSpeed({ ...DEFAULT_OFFER_CAROUSEL, speed: 0 })).toBe(0);
    expect(offerScrollSpeed({ ...DEFAULT_OFFER_CAROUSEL, enabled: false })).toBe(0);
  });
  it("accepts both directions and speeds 0 to 100 only", () => {
    expect(
      offerCarouselSchema.safeParse({
        ...DEFAULT_OFFER_CAROUSEL,
        speed: 100,
        direction: "backward",
      }).success,
    ).toBe(true);
    expect(offerCarouselSchema.safeParse({ ...DEFAULT_OFFER_CAROUSEL, speed: 101 }).success).toBe(
      false,
    );
    expect(offerCarouselSchema.safeParse({ ...DEFAULT_OFFER_CAROUSEL, speed: -1 }).success).toBe(
      false,
    );
  });
});
