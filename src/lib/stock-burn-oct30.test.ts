import { describe, expect, it } from "vitest";
import { effectivePriceCents, promoActive } from "./bm-stock";

// Owner-approved prices; the hosted rows are verified separately after saving.
const offers = [
  ["N6518", 199700, 179700],
  ["JD28103", 119700, 109700],
  ["JD28102", 99700, 79700],
  ["JD28101", 99700, 79700],
  ["JD27105", 69700, 59700],
  ["JD27104", 149700, 139700],
  ["JD27102", 69700, 59700],
  ["JD27101", 79700, 69700],
  ["JD19103", 99700, 79700],
] as const;
const end = "2026-10-31T23:59:00-03:00";

describe("queima autorizada em 30/out", () => {
  it.each(offers)(
    "%s aplica preço de queima e retorna ao normal no prazo",
    (_code, regular, promotional) => {
      const row = { price_cents: regular, promo_price_cents: promotional, promo_ends_at: end };
      expect(effectivePriceCents(row, Date.parse("2026-11-01T02:58:59Z"))).toBe(promotional);
      expect(effectivePriceCents(row, Date.parse("2026-11-01T02:59:00Z"))).toBe(regular);
      expect(promoActive(row, Date.parse("2026-11-01T02:59:00Z"))).toBe(false);
    },
  );
});
