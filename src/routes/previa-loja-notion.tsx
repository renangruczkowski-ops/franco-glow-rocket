import { createFileRoute } from "@tanstack/react-router";
import { BestSellerCard } from "@/components/best-seller-card";
import type { Product } from "@/lib/catalog";
import { toast } from "sonner";

/**
 * PRÉVIA TEMPORÁRIA (somente preview, nunca publicar):
 * mostra como os itens sincronizados do Notion ficariam no layout da Loja.
 * Dados 100% simulados em memória — nenhuma leitura ou gravação no banco,
 * nenhum item é movido para produtos. Remover esta rota após a validação.
 */

const simulatedItems: Product[] = [
  {
    id: 900001,
    category: "facebook",
    platform: "Facebook BM",
    name: "🇧🇷BM 2023 2K DISPARO + 291K GASTOS🇧🇷",
    description: "R$ 291.779,76 gastos · 2023 · BM verificada",
    attributes: ["BM verificada", "2K disparos", "5 contas"],
    bullets: [],
    price: 597,
    stock: 1,
    highlight: 0,
    tag: "BM",
    available: true,
  },
  {
    id: 900002,
    category: "facebook",
    platform: "Facebook BM",
    name: "🇺🇸BM 2026 FRANCO DÓLAR 9,5K JD13102 - 3 CONTAS🇺🇸",
    description: "US$ 1.902 (R$ 9.510) gastos · 2026 · 3 contas · sem dívidas",
    attributes: ["BM em dólar", "3 contas", "Sem dívidas"],
    bullets: [],
    price: 1497,
    stock: 1,
    highlight: 0,
    tag: "BM",
    available: true,
  },
  {
    id: 900003,
    category: "facebook",
    platform: "Facebook BM",
    name: "🇧🇷BM 2023 FRANCO 1,5K SEM GASTOS JD19102 - 5 CONTAS🇧🇷",
    description: "Sem gastos · 2023 · 5 contas · limite Meta R$ 1.300",
    attributes: ["Sem gastos", "5 contas", "Limite R$ 1.300"],
    bullets: [],
    price: 597,
    stock: 1,
    highlight: 0,
    tag: "BM",
    available: true,
  },
  {
    id: 900004,
    category: "facebook",
    platform: "Facebook BM",
    name: "🇵🇭BM 2023 FRANCO MISTA 4,4K JD19103 - 5 CONTAS🇧🇷",
    description: "R$ 4.405,61 gastos · 2023 · 5 contas · limite Meta R$ 1.300",
    attributes: ["BM mista", "5 contas"],
    bullets: [],
    price: 997,
    stock: 1,
    highlight: 0,
    tag: "BM",
    available: true,
  },
  {
    id: 900005,
    category: "facebook",
    platform: "Facebook BM",
    name: "🔥BM 2K DISPAROS C/ PERFIL - FRANCOCONTINGENCIA🔥",
    description: "API do WhatsApp · 2K disparos · com perfil",
    attributes: ["API WhatsApp", "Com perfil"],
    bullets: [],
    price: 597,
    stock: 1,
    highlight: 0,
    tag: "BM",
    available: true,
  },
  {
    id: 900006,
    category: "facebook",
    platform: "Facebook BM",
    name: "🇧🇷BM 2024 FRANCO 16 JD20101 - 5 CONTAS🇧🇷",
    description: "R$ 16,00 gastos · 2024 · 5 contas · sem dívidas",
    attributes: ["2024", "5 contas", "Sem dívidas"],
    bullets: [],
    price: 697,
    stock: 1,
    highlight: 0,
    tag: "BM",
    available: true,
  },
];

export const Route = createFileRoute("/previa-loja-notion")({
  head: () => ({
    meta: [
      { title: "Prévia simulada — BMs do Notion na Loja | Franco Contingência" },
      {
        name: "description",
        content:
          "Prévia visual temporária com dados simulados dos itens sincronizados do Notion no layout da Loja.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PreviaLojaNotion,
});

function PreviaLojaNotion() {
  const simulatedAdd = (product: Product) => {
    toast.info("Prévia simulada", {
      description: `"${product.name}" não foi adicionado ao carrinho — esta página é apenas uma simulação visual.`,
    });
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 rounded-xl border border-warning/45 bg-warning/10 p-4">
        <p className="text-sm font-semibold text-warning">Prévia simulada — somente preview</p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Estes cards usam dados simulados baseados nos itens sincronizados do Notion. Nenhum item
          foi movido para produtos, nada foi gravado no banco e os botões de compra estão
          desativados. Os links dos títulos não abrem páginas reais.
        </p>
      </div>

      <h1 className="font-display text-2xl font-semibold sm:text-3xl">
        BMs com Gastos — como ficariam na Loja
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {simulatedItems.length} itens de exemplo, no mesmo card usado em /loja e Mais vendidos.
      </p>

      <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
        {simulatedItems.map((product) => (
          <BestSellerCard
            key={product.id}
            product={product}
            onAdd={simulatedAdd}
            curated={false}
            showHighlight={false}
            compact
          />
        ))}
      </div>
    </main>
  );
}
