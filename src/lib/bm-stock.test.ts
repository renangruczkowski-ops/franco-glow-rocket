import { describe, expect, it } from "vitest";
import {
  belongsInSpendStore,
  bmCycleLabel,
  bmCycleTotalLabel,
  bmDebtLabel,
  isHybridBm,
  parseBmInfo,
} from "./bm-stock";
import {
  discountPercent,
  effectivePriceCents,
  EMPTY_FILTERS,
  generateMetaDescription,
  matchesFilters,
  metaSummary,
  parseFaq,
  promoActive,
  type BmStockItem,
} from "@/lib/bm-stock";

const base: BmStockItem = {
  id: "1",
  slug: "bm-1",
  title: "BM 2021",
  category: null,
  asset_type: "meta_ads",
  year: 2021,
  verified: true,
  tier: 1,
  price_cents: 100000,
  promo_price_cents: 72000,
  promo_ends_at: null,
  offer_of_day: false,
  status: "published",
  sale_mode: "ready_delivery",
  info: "",
  details: {
    currency: "USD",
    accounts: [
      {
        code: "CA01",
        created: true,
        spend_origin: 500,
        spend_brl: 2700,
        limit: 250,
        balance: 10,
        verified: true,
      },
      { code: "CA02", created: true, unlimited: true, active: false },
      { code: "CA03", created: false },
    ],
  },
  visible: true,
  sort_order: 0,
};

describe("promoção", () => {
  it("calcula desconto e preço efetivo", () => {
    expect(discountPercent(100000, 72000)).toBe(28);
    expect(effectivePriceCents(base)).toBe(72000);
  });
  it("expira pela data", () => {
    expect(promoActive({ ...base, promo_ends_at: "2000-01-01T00:00:00Z" })).toBe(false);
  });
});

describe("Meta Ads", () => {
  it("ausência de ciclo e dívida equivale a nenhum", () => {
    const p = parseBmInfo("CA01:\nLimite Meta: R$ 100,00");
    expect(p.accounts[0]?.cycle).toBe("Sem ciclo");
    expect(p.accounts[0]?.debt).toBe(0);
    const item = { ...base, details: { accounts: p.accounts } };
    expect(bmCycleLabel(item)).toBe("Sem ciclo");
    expect(bmDebtLabel(item)).toBe("Sem dívida");
    expect(
      parseBmInfo("CA01:\nLimite Meta: R$ 100,00\n➡️Informações Extras:\nCA01 isenta de impostos")
        .accounts,
    ).toHaveLength(1);
  });
  it("preserva valores existentes e identifica híbrida explicitamente", () => {
    const p = parseBmInfo("CA01: HÍBRIDA\nCiclo: R$ 200,00\nDívida: R$ 25,00");
    expect(p.accounts[0]?.debt).toBe(25);
    expect(p.accounts[0]?.cycle).toBe("R$ 200,00");
    expect(isHybridBm({ ...base, details: { accounts: p.accounts } })).toBe(true);
    expect(isHybridBm(base)).toBe(false);
    expect(parseBmInfo("CA01:\nDívidas: R$ 485,00").accounts[0]?.debt).toBe(485);
  });
  it("resume contas ignorando slots não criados", () => {
    const s = metaSummary(base.details);
    expect(s.accountCount).toBe(3);
    expect(s.createdCount).toBe(2);
    expect(s.totalSpend).toBe(2700);
    expect(s.unlimited).toBe(true);
    expect(s.mixedStatus).toBe(true);
  });
  it("gera descrição com slot", () => {
    const text = generateMetaDescription(base);
    expect(text.startsWith("BM 2021 FRANCO USD")).toBe(true);
    expect(text).toContain("CA03 — SLOT DISPONÍVEL PARA CRIAÇÃO // CONTA NÃO CRIADA");
  });
});

describe("filtros", () => {
  it("combina tipo e limite", () => {
    expect(matchesFilters(base, { ...EMPTY_FILTERS, type: "meta_ads", limit: "unlimited" })).toBe(
      true,
    );
    expect(matchesFilters(base, { ...EMPTY_FILTERS, type: "google_ads" })).toBe(false);
    expect(matchesFilters(base, { ...EMPTY_FILTERS, accounts: "3", currency: "USD" })).toBe(true);
  });
});

it("lê FAQ em blocos", () => {
  expect(parseFaq("Como recebo?\nPor e-mail.\n\nPrazo?\nImediato")).toEqual([
    { q: "Como recebo?", a: "Por e-mail." },
    { q: "Prazo?", a: "Imediato" },
  ]);
});

describe("resumo do card de oferta", () => {
  it("soma o ciclo em um único valor na moeda de origem, sem conversão", () => {
    const item = {
      ...base,
      details: {
        currency: "USD",
        accounts: [
          { code: "CA01", created: true, cycle: "US$ 3,04 = R$ 15,36" },
          { code: "CA02", created: true, cycle: "US$ 2,00 = R$ 10,11" },
        ],
      },
    };
    expect(bmCycleTotalLabel(item)).toBe("US$\u00a05,04");
    expect(bmCycleLabel(item)).toContain("·");
  });
  it("sem ciclos informados mostra não informado, não lista contas", () => {
    expect(bmCycleTotalLabel(base)).toBe("Não informado");
  });
});

describe("vitrine BMS com Gastos", () => {
  const semGastos: BmStockItem = {
    ...base,
    title: "BM 2025 FRANCO SEM GASTOS JD0911-3 - 5 CONTAS",
    details: { total_spend: 0, accounts: [] },
  };
  it("BM sem gastos vinda do Notion entra na vitrine", () => {
    expect(belongsInSpendStore(semGastos, true)).toBe(true);
  });
  it("BM sem gastos cadastrada fora do Notion continua fora", () => {
    expect(belongsInSpendStore(semGastos, false)).toBe(false);
  });
  it("ativo que não é BM nunca entra, mesmo vindo do Notion", () => {
    expect(
      belongsInSpendStore(
        { ...semGastos, asset_type: "whatsapp_api" as BmStockItem["asset_type"] },
        true,
      ),
    ).toBe(false);
  });
});
