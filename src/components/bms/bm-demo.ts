import type { BmStockItem } from "@/lib/bm-stock";

/** Itens fictícios só para conferência visual no preview (?demo=1 em DEV). Nunca gravados nem vendáveis. */
const base = { category: null, tier: null, promo_price_cents: null, promo_ends_at: null, offer_of_day: false, status: "available", sale_mode: "whatsapp_only", info: "", visible: true, sort_order: 0 } as const;
const acct = (spend: number, cycle: string, debt = 0) => ({ created: true, spend_origin: spend, cycle, debt });

export const DEMO_BM_ITEMS: BmStockItem[] = [
  { ...base, id: "demo-1", slug: "demo-1", title: "[DEMO] BM 2023 verificada · 5 contas", asset_type: "meta_ads", year: 2023, verified: true, price_cents: 89700, offer_of_day: true, details: { currency: "BRL", accounts: [acct(1200, "R$ 100"), acct(800, "R$ 100")] } },
  { ...base, id: "demo-2", slug: "demo-2", title: "[DEMO] BM dólar com histórico de gastos", asset_type: "meta_ads", year: 2022, verified: true, price_cents: 157000, details: { currency: "USD", accounts: [acct(3400, "US$ 250")] } },
  { ...base, id: "demo-3", slug: "demo-3", title: "[DEMO] BM euro · 3 contas", asset_type: "meta_ads", year: 2024, verified: false, price_cents: 64900, details: { currency: "EUR", accounts: [acct(950, "€ 50")] } },
  { ...base, id: "demo-4", slug: "demo-4", title: "[DEMO] BM API WhatsApp 250 disparos com nome bem longo para testar quebra", asset_type: "bm_disparo", year: 2025, verified: true, price_cents: 19700, details: {} },
  { ...base, id: "demo-5", slug: "demo-5", title: "[DEMO] BM sem descrição (dados pendentes)", asset_type: "meta_ads", year: null, verified: false, price_cents: 39900, details: { currency: "BRL", data_pending: true } },
  { ...base, id: "demo-6", slug: "demo-6", title: "[DEMO] BM dólar alto gasto", asset_type: "meta_ads", year: 2021, verified: true, price_cents: 459000, details: { currency: "USD", accounts: [acct(12500, "US$ 500"), acct(8000, "US$ 500")] } },
] as unknown as BmStockItem[];
