import type { BmStockItem } from "./bm-stock";

/** Regra da dona (04/11): Oferta do Dia = só BMS com a tag "🔥PROMOÇÃO DO DIA" nas Informações do Notion. */
export const DAILY_OFFER_TAG = "PROMOÇÃO DO DIA";

/** 23/11: a dona também usa "OFERTA RELÂMPAGO" no Notion como marca de oferta. */
export const FLASH_OFFER_TAG = /OFERTA\s+REL[ÂA]MPAGO/;

export function hasDailyOfferTag(info: string | null | undefined): boolean {
  const text = (info ?? "").toUpperCase();
  return text.includes(DAILY_OFFER_TAG) || FLASH_OFFER_TAG.test(text);
}

export function isDailyOffer(item: Pick<BmStockItem, "visible" | "status" | "info">): boolean {
  return item.visible && item.status === "published" && hasDailyOfferTag(item.info);
}

/** Preços e cadastro não são alterados. */
export function selectDailyOffers(items: BmStockItem[]): BmStockItem[] {
  return items.filter(isDailyOffer);
}

export function offersFirst(items: BmStockItem[]): BmStockItem[] {
  return [...items.filter(isDailyOffer), ...items.filter((item) => !isDailyOffer(item))];
}

/** BMs já no desconto máximo: cupom não se aplica (pedido do dono, 28/10). */
export const NO_COUPON_BM_IDS: readonly string[] = ["a0625343-704d-40c8-85ef-8c6d56edffb9"];
/** BMs fixadas em primeiro lugar na vitrine (destaque de saída rápida). */
export const PINNED_BM_IDS: readonly string[] = ["a0625343-704d-40c8-85ef-8c6d56edffb9"];
export const couponAllowed = (id: string) => !NO_COUPON_BM_IDS.includes(id);
export function pinFirst<T extends { id: string }>(items: T[]): T[] {
  const rank = (i: T) => {
    const k = PINNED_BM_IDS.indexOf(i.id);
    return k < 0 ? Infinity : k;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}
