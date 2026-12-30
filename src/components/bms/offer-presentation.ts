import { promoActive, type BmStockItem } from "@/lib/bm-stock";

/** Editorial classifications only; never infer hybrid status from title/cycle/debt. */
export function offerPresentation(item: BmStockItem) {
  const labels = [
    item.category ?? "",
    item.info ?? "",
    ...(item.details.attributes ?? []).map((a) => `${a.label} ${a.value}`),
  ].join("\n");
  const burn = /\bqueima\s+(?:de\s+)?estoque\b/i.test(labels);
  const blackFriday = /\bblack\s*friday\b/i.test(labels);
  const promotion = burn || blackFriday || /\bpromo[çc][aã]o\b/i.test(labels) || promoActive(item);
  const hybrid =
    (item.details.accounts ?? []).some((a) => a.hybrid === true) ||
    (item.details.attributes ?? []).some(
      (a) => /h[íi]brida/i.test(a.label) && /^(sim|true|h[íi]brida)$/i.test(a.value.trim()),
    );
  return { burn, blackFriday, promotion, hybrid };
}
