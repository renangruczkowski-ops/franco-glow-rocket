// Estoque de BMs com Gastos: tipos e regras puras (sem acesso a dados).

export const BM_ASSET_TYPES = [
  { value: "meta_ads", label: "Meta Ads" },
  { value: "google_ads", label: "Google Ads" },
  { value: "bm_disparo", label: "BM Disparo" },
  { value: "perfis", label: "Perfis" },
  { value: "paginas", label: "Páginas" },
  { value: "proxys", label: "Proxys" },
  { value: "tiktok_ads", label: "TikTok Ads" },
  { value: "shopify_payments", label: "Shopify Payments" },
] as const;
export type BmAssetType = (typeof BM_ASSET_TYPES)[number]["value"];
export type BmStatus = "draft" | "published" | "sold";
/** Tipo de venda: independente da categoria e do status. */
export type BmSaleMode = "ready_delivery" | "whatsapp_only";
export const BM_SALE_MODE_LABEL: Record<BmSaleMode, string> = {
  ready_delivery: "Pronta entrega",
  whatsapp_only: "Somente pelo WhatsApp",
};
export const canBuyOnSite = (item: Pick<BmStockItem, "sale_mode" | "status">) =>
  item.sale_mode === "ready_delivery" && item.status === "published";
export const BM_STATUS_LABEL: Record<BmStatus, string> = {
  draft: "Rascunho",
  published: "Publicado",
  sold: "Vendido",
};

export function assetTypeLabel(t: string): string {
  return BM_ASSET_TYPES.find((a) => a.value === t)?.label ?? t;
}

export type BmAdAccount = {
  code: string;
  created: boolean;
  active?: boolean;
  spend_origin?: number | null;
  spend_brl?: number | null;
  recent_spend_date?: string;
  limit?: number | null;
  unlimited?: boolean;
  cycle?: string;
  hybrid?: boolean;
  funding?: "prepaid" | "card" | "none" | "";
  credit_line?: boolean;
  limit_lock?: boolean;
  debt?: number | null;
  recent_charge?: boolean;
  tax_exempt?: boolean;
  verified?: boolean;
  balance?: number | null;
  notes?: string;
};

export type BmMetaDetails = {
  currency?: string;
  country?: string;
  ran_white?: boolean;
  no_restrictions?: boolean;
  has_debt?: boolean;
  accounts?: BmAdAccount[];
};
export type BmGoogleDetails = {
  total_spend?: number | null;
  balance?: number | null;
  cycle?: string;
  niche?: string;
};
export type BmAttribute = { label: string; value: string };
export type BmDetails = BmMetaDetails &
  BmGoogleDetails & {
    attributes?: BmAttribute[];
    from_info?: boolean;
    account_count?: number | null;
    data_pending?: boolean;
  };

export type BmStockItem = {
  id: string;
  slug: string;
  title: string;
  category: string | null;
  asset_type: string;
  year: number | null;
  verified: boolean;
  tier: number | null;
  price_cents: number | null;
  promo_price_cents: number | null;
  promo_ends_at: string | null;
  offer_of_day: boolean;
  status: BmStatus;
  sale_mode: BmSaleMode;
  info: string;
  details: BmDetails;
  visible: boolean;
  sort_order: number;
};

export function formatBmPrice(cents: number | null | undefined): string | null {
  if (cents === null || cents === undefined) return null;
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatMoney(value: number | null | undefined, currency = "BRL"): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  try {
    return value.toLocaleString("pt-BR", {
      style: "currency",
      currency: currency || "BRL",
      maximumFractionDigits: 2,
    });
  } catch {
    return `${currency} ${value.toLocaleString("pt-BR")}`;
  }
}

/** Promoção ativa: preço promocional menor que o cheio e (sem data ou data futura). */
export function promoActive(
  item: Pick<BmStockItem, "price_cents" | "promo_price_cents" | "promo_ends_at">,
  now = Date.now(),
): boolean {
  if (item.promo_price_cents === null || item.price_cents === null) return false;
  if (item.promo_price_cents >= item.price_cents) return false;
  if (item.promo_ends_at && new Date(item.promo_ends_at).getTime() <= now) return false;
  return true;
}

export function effectivePriceCents(
  item: Pick<BmStockItem, "price_cents" | "promo_price_cents" | "promo_ends_at">,
  now = Date.now(),
): number | null {
  return promoActive(item, now) ? item.promo_price_cents : item.price_cents;
}

export function discountPercent(price: number | null, promo: number | null): number | null {
  if (!price || promo === null || promo >= price) return null;
  return Math.round(((price - promo) / price) * 100);
}

/** Valores desconhecidos ficam null (exibidos como "—"), nunca como zero. */
export type BmMetaSummary = {
  totalSpend: number | null;
  totalCycle: number | null;
  totalDebt: number | null;
  accountCount: number;
  createdCount: number;
  limitLabel: string;
  maxLimit: number | null;
  unlimited: boolean;
  totalBalance: number | null;
  mixedStatus: boolean;
};

function sumKnown(values: Array<number | null | undefined>): number | null {
  const known = values.filter((v): v is number => typeof v === "number" && !Number.isNaN(v));
  return known.length ? known.reduce((s, v) => s + v, 0) : null;
}

export function metaSummary(details: BmDetails): BmMetaSummary {
  const accounts = details.accounts ?? [];
  const created = accounts.filter((a) => a.created);
  const totalSpend =
    details.total_spend ?? sumKnown(created.map((a) => a.spend_brl ?? a.spend_origin));
  const cycleNums = created.map((a) => (a.cycle ? parseMoneyText(a.cycle) : null));
  const totalCycle = sumKnown(cycleNums);
  const debts = created.map((a) => a.debt).filter((v): v is number => typeof v === "number");
  const totalDebt = debts.length ? debts.reduce((x, y) => x + y, 0) : null;
  const totalBalance = sumKnown(created.map((a) => a.balance));
  const unlimited = created.some((a) => a.unlimited);
  const limits = created.map((a) => a.limit).filter((v): v is number => typeof v === "number");
  const maxLimit = limits.length ? Math.max(...limits) : null;
  const actives = created.map((a) => a.active !== false);
  return {
    totalSpend,
    totalCycle,
    totalDebt,
    accountCount: details.account_count ?? accounts.length,
    createdCount: created.length,
    unlimited,
    maxLimit,
    totalBalance,
    limitLabel: unlimited ? "Ilimitada" : maxLimit !== null ? formatMoney(maxLimit) : "—",
    mixedStatus: actives.includes(true) && actives.includes(false),
  };
}

const yn = (v: boolean | undefined) => (v ? "SIM" : "NÃO");

/** Bloco gerado automaticamente (somente leitura) para Meta Ads. */
export function generateMetaDescription(
  item: Pick<BmStockItem, "year" | "verified" | "details">,
): string {
  const d = item.details ?? {};
  const cur = (d.currency || "BRL").toUpperCase();
  const lines: string[] = [];
  lines.push(
    `BM ${item.year ?? ""} FRANCO ${cur}${d.country ? ` ${d.country}` : ""}`
      .replace(/\s+/g, " ")
      .trim(),
  );
  lines.push(
    `Verificada: ${yn(item.verified)} · Rodou White: ${yn(d.ran_white)} · Sem restrições: ${yn(d.no_restrictions)} · Dívidas na BM: ${yn(d.has_debt)}`,
  );
  (d.accounts ?? []).forEach((a, i) => {
    const code = a.code || `CA${String(i + 1).padStart(2, "0")}`;
    if (!a.created) {
      lines.push(`${code} — SLOT DISPONÍVEL PARA CRIAÇÃO // CONTA NÃO CRIADA`);
      return;
    }
    const parts = [
      a.active === false ? "Fechada" : "Ativa",
      `Gastos ${formatMoney(a.spend_origin ?? null, cur)}${a.spend_brl != null && cur !== "BRL" ? ` (${formatMoney(a.spend_brl)})` : ""}`,
      `Limite ${a.unlimited ? "ilimitada" : formatMoney(a.limit ?? null, cur)}`,
    ];
    if (a.cycle) parts.push(`Ciclo ${a.cycle}`);
    if (a.funding)
      parts.push(
        a.funding === "prepaid" ? "Pré-pago" : a.funding === "card" ? "Cartão" : "Sem fundo",
      );
    if (a.credit_line) parts.push("Linha de crédito");
    if (a.limit_lock) parts.push("Trava de limite");
    if (a.debt) parts.push(`Dívida ${formatMoney(a.debt, cur)}`);
    if (a.tax_exempt) parts.push("Isenta 12%");
    parts.push(a.verified ? "✅" : "🔴");
    lines.push(`${code} — ${parts.join(" · ")}`);
  });
  return lines.join("\n");
}

export function bmInfoLines(info: string): string[] {
  return info
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function bmWhatsappLink(base: string, title: string): string {
  const message = `Olá! Tenho interesse em: ${title}`;
  return `${base}${base.includes("?") ? "&" : "?"}text=${encodeURIComponent(message)}`;
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Título automático (editável) a partir dos dados. */
export function autoTitle(
  item: Pick<BmStockItem, "asset_type" | "year" | "verified" | "details">,
): string {
  const label = assetTypeLabel(item.asset_type);
  if (item.asset_type === "meta_ads") {
    const s = metaSummary(item.details ?? {});
    return `BM ${item.year ?? ""} ${(item.details?.currency || "BRL").toUpperCase()} · ${s.accountCount} conta${s.accountCount === 1 ? "" : "s"}${item.verified ? " · Verificada" : ""}`
      .replace(/\s+/g, " ")
      .trim();
  }
  if (item.asset_type === "google_ads")
    return `Google Ads ${item.year ?? ""}${item.details?.niche ? ` · ${item.details.niche}` : ""}`
      .replace(/\s+/g, " ")
      .trim();
  return `${label} ${item.year ?? ""}`.trim();
}

/** Perguntas frequentes salvas em texto: blocos separados por linha em branco; 1ª linha = pergunta. */
export function parseFaq(text: string): Array<{ q: string; a: string }> {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [q, ...rest] = block.split("\n");
      return { q: (q ?? "").trim(), a: rest.join("\n").trim() };
    })
    .filter((f) => f.q);
}

/* ---------- Filtros do catálogo ---------- */
export type BmFilters = {
  type: string;
  search: string;
  priceMin: string;
  priceMax: string;
  spendMin: string;
  spendMax: string;
  verified: "" | "yes" | "no";
  accounts: "" | "1" | "3" | "5" | "5+";
  limit: "" | "lt1k" | "1k-5k" | "5k+" | "unlimited";
  year: string;
  currency: string;
  debt: "" | "yes" | "no";
};
export const EMPTY_FILTERS: BmFilters = {
  type: "",
  search: "",
  priceMin: "",
  priceMax: "",
  spendMin: "",
  spendMax: "",
  verified: "",
  accounts: "",
  limit: "",
  year: "",
  currency: "",
  debt: "",
};

export function spendOf(item: BmStockItem): number | null {
  return item.asset_type === "google_ads"
    ? (item.details?.total_spend ?? null)
    : metaSummary(item.details ?? {}).totalSpend;
}

export function matchesFilters(item: BmStockItem, f: BmFilters, now = Date.now()): boolean {
  if (f.type && item.asset_type !== f.type) return false;
  const term = f.search.trim().toLowerCase();
  if (term && !`${item.title} ${item.info}`.toLowerCase().includes(term)) return false;
  const price = effectivePriceCents(item, now);
  const num = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : null);
  const pMin = num(f.priceMin),
    pMax = num(f.priceMax);
  if (pMin !== null && (price === null || price / 100 < pMin)) return false;
  if (pMax !== null && (price === null || price / 100 > pMax)) return false;
  const sMin = num(f.spendMin),
    sMax = num(f.spendMax);
  if (sMin !== null || sMax !== null) {
    const spend = spendOf(item);
    // Gasto não informado não entra em filtros de gasto (não é tratado como zero).
    if (spend === null) return false;
    if (sMin !== null && spend < sMin) return false;
    if (sMax !== null && spend > sMax) return false;
  }
  if (f.verified && item.verified !== (f.verified === "yes")) return false;
  if (f.year && String(item.year ?? "") !== f.year) return false;
  if (f.currency && (item.details?.currency || "").toUpperCase() !== f.currency) return false;
  if (f.debt && Boolean(item.details?.has_debt) !== (f.debt === "yes")) return false;
  if (f.accounts || f.limit) {
    if (item.asset_type !== "meta_ads") return false;
    const s = metaSummary(item.details ?? {});
    if (
      f.accounts === "5+"
        ? s.accountCount <= 5
        : f.accounts && s.accountCount !== Number(f.accounts)
    )
      return false;
    if (f.limit === "unlimited" && !s.unlimited) return false;
    if (f.limit && f.limit !== "unlimited") {
      if (s.unlimited || s.maxLimit === null) return false;
      if (f.limit === "lt1k" && s.maxLimit >= 1000) return false;
      if (f.limit === "1k-5k" && (s.maxLimit < 1000 || s.maxLimit > 5000)) return false;
      if (f.limit === "5k+" && s.maxLimit <= 5000) return false;
    }
  }
  return true;
}

/* ---------- Leitura da descrição vinda do Notion ---------- */

/** "R$ 34.320,62" | "US$ 1,234.56" | "€ 500" → número; null se não houver valor. */
export function parseMoneyText(raw: string): number | null {
  const m = raw.match(/-?\d[\d.,]*/);
  if (!m) return null;
  let n = m[0].replace(/[.,]$/, "");
  const lastComma = n.lastIndexOf(","),
    lastDot = n.lastIndexOf(".");
  if (lastComma > lastDot) n = n.replace(/\./g, "").replace(",", ".");
  else if (lastDot > lastComma && lastComma >= 0) n = n.replace(/,/g, "");
  else if (lastDot >= 0 && /\.\d{3}$/.test(n)) n = n.replace(/\./g, "");
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

function currencyFromText(s: string): string | null {
  if (/US\$|U\$|USD/i.test(s)) return "USD";
  if (/€|EUR/i.test(s)) return "EUR";
  if (/£|GBP/i.test(s)) return "GBP";
  if (/R\$|BRL/i.test(s)) return "BRL";
  return null;
}
function currencyFromTitle(title: string): string | null {
  const flags: [string, string][] = [
    ["🇺🇸", "USD"],
    ["🇪🇺", "EUR"],
    ["🇬🇧", "GBP"],
    ["🇧🇷", "BRL"],
  ];
  let best: [number, string] | null = null;
  for (const [f, c] of flags) {
    const i = title.indexOf(f);
    if (i >= 0 && (!best || i < best[0])) best = [i, c];
  }
  return best?.[1] ?? null;
}

export type ParsedBmInfo = {
  totalSpend: number | null;
  year: number | null;
  verified: boolean;
  accountCount: number | null;
  accounts: BmAdAccount[];
  currency: string | null;
};

/** Extrai GASTOS TOTAIS, ANO, verificação, contas, ciclo e dívida do texto do Notion. Nada é inventado. */
export function parseBmInfo(info: string | null | undefined): ParsedBmInfo {
  const text = info ?? "";
  const get = (re: RegExp) => text.match(re)?.[1]?.trim() ?? null;
  const totalRaw = get(/GASTOS\s+TOTAIS\s*:\s*([^\n]+)/i);
  const yearRaw = get(/ANO\s+DE\s+CRIA[ÇC][ÃA]O\s*:\s*(\d{4})/i);
  const countRaw = get(/CONTAS\s+DE\s+AN[ÚU]NCIOS?\s*:\s*(\d+)/i);
  const accounts: BmAdAccount[] = [];
  const blocks: string[] = [];
  for (const ln of text.split("\n")) {
    if (/➡️|Informa[çc][õo]es\s+Extras/i.test(ln)) break;
    if (/^[^A-Za-z0-9]{0,6}CA\d{1,3}\s*(?::|[–—-])/i.test(ln.trim())) blocks.push(ln);
    else if (blocks.length) blocks[blocks.length - 1] += "\n" + ln;
  }
  for (const b of blocks) {
    const code = b.match(/CA\d{1,3}/i)?.[0].toUpperCase() ?? "";
    const firstLine = b.split("\n")[0] ?? "";
    const line = (re: RegExp) => b.match(re)?.[1]?.trim() ?? null;
    const spend = line(/\bGastos\s*:\s*([^\n]+)/i);
    const limit = line(/Limite(?:\s+Meta)?(?:\s+informado)?\s*:\s*([^\n]+)/i);
    const cycle = line(/Ciclo\s*:\s*([^\n]+)/i);
    const debt = line(/Deve\s*:\s*([^\n]+)/i) ?? line(/D[íi]vidas?\s*:\s*([^\n]+)/i);
    const funds = line(/Fundos?[^\n:]*:\s*([^\n]+)/i);
    accounts.push({
      code,
      created: true,
      active: true,
      spend_origin: spend ? parseMoneyText(spend) : /sem\s+gastos/i.test(firstLine) ? 0 : null,
      limit: limit && !/ilimit/i.test(limit) ? parseMoneyText(limit) : null,
      unlimited: !!limit && /ilimit/i.test(limit),
      cycle: cycle ?? "Sem ciclo",
      hybrid: /h[íi]brida/i.test(firstLine),
      debt: debt ? parseMoneyText(debt) : 0,
      balance: funds ? parseMoneyText(funds) : null,
    });
  }
  return {
    totalSpend: totalRaw ? parseMoneyText(totalRaw) : null,
    year: yearRaw ? Number(yearRaw) : null,
    verified: /BM\s+VERIFICADA|VERIFICADA\s+CNPJ/i.test(text),
    accountCount: countRaw ? Number(countRaw) : accounts.length || null,
    accounts,
    currency: (totalRaw && currencyFromText(totalRaw)) || null,
  };
}

/** Completa os dados exibidos a partir da descrição do Notion quando o cadastro estruturado está vazio. */
export function enrichBmItem<T extends BmStockItem>(item: T): T {
  const d = { ...(item.details ?? {}) } as BmDetails;
  const p = parseBmInfo(item.info);
  const titleCur = currencyFromTitle(item.title);
  if (!d.currency) {
    const c = p.currency ?? titleCur;
    if (c) d.currency = c;
  }
  if (!(d.accounts ?? []).length && p.accounts.length) {
    d.accounts = p.accounts;
    d.from_info = true;
  }
  if (d.total_spend == null && p.totalSpend != null) d.total_spend = p.totalSpend;
  if (d.account_count == null && p.accountCount != null) d.account_count = p.accountCount;
  if (d.has_debt == null && (d.accounts ?? []).some((a) => (a.debt ?? 0) > 0)) d.has_debt = true;
  const year =
    item.year ??
    p.year ??
    (item.title.match(/\bBM\s+(20\d{2})\b/i)?.[1]
      ? Number(item.title.match(/\bBM\s+(20\d{2})\b/i)![1])
      : null);
  const verified = item.verified || p.verified || /VERIFICADA/i.test(item.title);
  return { ...item, details: d, year, verified };
}

/** Só entra na loja BMs com Gastos o que tem dado de gasto ou veio da base do Notion. */
export function hasSpendData(item: BmStockItem): boolean {
  const d = item.details ?? {};
  return d.total_spend != null || (d.accounts ?? []).length > 0;
}

/** Gasto explicitamente zero: GASTOS TOTAIS = 0, "sem gastos" no título ou categoria "BM sem gasto". Limite não é gasto. */
export function isZeroSpend(item: BmStockItem): boolean {
  if (item.details?.total_spend === 0) return true;
  if (/\bSEM\s+GASTOS?\b/i.test(item.title)) return true;
  return (item.category ?? "").trim().toLowerCase() === "bm sem gasto";
}

/** Vitrine BMS com Gastos: toda BM vinda do Notion entra (inclusive "sem gastos"); itens manuais precisam ter gasto informado e não zero. */
export function belongsInSpendStore(item: BmStockItem, linkedToNotion: boolean): boolean {
  if (item.asset_type !== "meta_ads") return false;
  if (linkedToNotion) return true;
  return !isZeroSpend(item) && hasSpendData(item);
}

/** Absence means none by the owner’s Notion convention; retain explicit amounts/text. */
export function bmCycleLabel(item: BmStockItem): string {
  const values = [
    ...new Set(
      (item.details.accounts ?? [])
        .filter((a) => a.created)
        .map((a) => a.cycle?.trim())
        .filter((v): v is string => !!v && !/^sem\s+ciclo$/i.test(v) && parseMoneyText(v) !== 0),
    ),
  ];
  return values.length ? values.join(" · ") : item.details.cycle || "Sem ciclo";
}

/** Resumo do card: ciclo somado em um único valor na moeda de origem, sem conversão; ciclos por conta ficam nos detalhes. */
export function bmCycleTotalLabel(item: BmStockItem): string {
  const total = metaSummary(item.details ?? {}).totalCycle;
  return total == null ? "Não informado" : formatMoney(total, item.details.currency || "BRL");
}
export function bmDebtLabel(item: BmStockItem): string {
  const debt = metaSummary(item.details ?? {}).totalDebt;
  return debt && debt > 0
    ? formatMoney(debt, item.details.currency || "BRL")
    : item.details.has_debt
      ? "Com dívida"
      : "Sem dívida";
}
export function isHybridBm(item: BmStockItem): boolean {
  return (
    /\bh[íi]bridas?\b/i.test(`${item.title} ${item.info}`) ||
    (item.details.accounts ?? []).some((a) => a.hybrid === true)
  );
}
