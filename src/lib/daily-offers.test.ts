import { describe, expect, it } from "vitest";
import {
  selectDailyOffers,
  offersFirst,
  isDailyOffer,
  couponAllowed,
  pinFirst,
} from "./daily-offers";
import type { BmStockItem } from "./bm-stock";

const bm = (id: string, info: string, extra: Partial<BmStockItem> = {}) =>
  ({
    id,
    info,
    visible: true,
    status: "published",
    offer_of_day: false,
    price_cents: 100,
    promo_price_cents: null,
    ...extra,
  }) as BmStockItem;

describe("Oferta do Dia pela tag do Notion", () => {
  it("só BMS com 🔥PROMOÇÃO DO DIA entram", () => {
    const tagged = bm("a", "TIER 3\n🔥PROMOÇÃO DO DIA");
    expect(selectDailyOffers([tagged, bm("b", "🔥PROMOÇÃO QUEIMA ESTOQUE"), bm("c", "")])).toEqual([
      tagged,
    ]);
  });
  it("marcação antiga sem a tag não vira oferta", () => {
    expect(isDailyOffer(bm("x", "sem tag", { offer_of_day: true }))).toBe(false);
  });
  it("vendida ou oculta nunca aparece", () => {
    expect(isDailyOffer(bm("s", "🔥PROMOÇÃO DO DIA", { status: "sold" as never }))).toBe(false);
    expect(isDailyOffer(bm("h", "🔥PROMOÇÃO DO DIA", { visible: false }))).toBe(false);
  });
  it("ofertas primeiro sem mudar preço", () => {
    const n = bm("n", ""),
      o = bm("o", "🔥PROMOÇÃO DO DIA");
    expect(offersFirst([n, o])).toEqual([o, n]);
    expect(o.price_cents).toBe(100);
  });
});

describe("JR20101", () => {
  it("cupom não vale para JR20101", () => {
    expect(couponAllowed("a0625343-704d-40c8-85ef-8c6d56edffb9")).toBe(false);
  });
  it("JR20101 aparece primeiro", () => {
    expect(pinFirst([{ id: "x" }, { id: "a0625343-704d-40c8-85ef-8c6d56edffb9" }])[0]?.id).toBe(
      "a0625343-704d-40c8-85ef-8c6d56edffb9",
    );
  });
});

describe("marca Oferta Relâmpago do Notion (23/11)", () => {
  it("conta OFERTA RELÂMPAGO como oferta do dia", async () => {
    const { hasDailyOfferTag } = await import("./daily-offers");
    expect(hasDailyOfferTag("⚡️ OFERTA RELÂMPAGO ⚡️\n✅ Verificada")).toBe(true);
    expect(hasDailyOfferTag("✅ Verificada")).toBe(false);
  });
  it("pacote '100 BMS' não fica preso por falta de nome de BM", async () => {
    const { notionBmReviewReasons } = await import("./notion-bm-eligibility");
    expect(
      notionBmReviewReasons({
        title: "🔥100 BMS VERIFICADAS 250 DISPAROS🔥",
        info: "",
        price_cents: 499700,
        available: true,
      }),
    ).toEqual([]);
  });
  it("pacote de BMS vende só pelo WhatsApp; BM avulsa segue pronta entrega", async () => {
    const { notionBmSaleMode } = await import("./notion-bm-eligibility");
    expect(notionBmSaleMode({ title: "🔥100 BMS VERIFICADAS 250 DISPAROS🔥" })).toBe(
      "whatsapp_only",
    );
    expect(notionBmSaleMode({ title: "🇺🇸100 BMS VERIFICADAS DROP ADS🇧🇷" })).toBe("whatsapp_only");
    expect(notionBmSaleMode({ title: "BM VERIFICADA 49K JD2311" })).toBe("ready_delivery");
  });
});
