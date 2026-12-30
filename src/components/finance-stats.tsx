import type { LucideIcon } from "lucide-react";
import {
  Award,
  BadgePercent,
  Banknote,
  Coins,
  Gift,
  Layers,
  ReceiptText,
  RotateCcw,
  ShoppingCart,
  Sparkles,
  Ticket,
  Trophy,
  Wallet,
} from "lucide-react";

export type FinanceData = {
  days: number;
  revenueCents: number;
  refundCents: number;
  discountCents: number;
  paidOrders: number;
  averageTicketCents: number;
  couponRedemptions: number;
  walletRealCents: number;
  walletPromoCents: number;
  pointsOutstanding: number;
  pointsInPeriod: number;
  activeTiers: number;
  activeBenefits: number;
  activeMilestones: number;
};

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (n: number) => n.toLocaleString("pt-BR");

export type StatItem = {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  tone: string;
};

/** Grupos separados: receita (período), carteira (posição atual) e fidelidade — nunca somados entre si. */
export function financeGroups(
  d: FinanceData,
): Array<{ id: string; title: string; scope: string; tab: string; items: StatItem[] }> {
  return [
    {
      id: "revenue",
      title: "Receita",
      scope: `Últimos ${d.days} dias · Produção, sem testes, estornos descontados`,
      tab: "visao",
      items: [
        { label: "Receita confirmada", value: brl(d.revenueCents), icon: Banknote, tone: "green" },
        { label: "Pedidos pagos", value: num(d.paidOrders), icon: ShoppingCart, tone: "blue" },
        {
          label: "Ticket médio",
          value: brl(d.averageTicketCents),
          icon: ReceiptText,
          tone: "cyan",
        },
        { label: "Estornos descontados", value: brl(d.refundCents), icon: RotateCcw, tone: "pink" },
        {
          label: "Descontos concedidos",
          value: brl(d.discountCents),
          icon: BadgePercent,
          tone: "gold",
        },
        { label: "Cupons usados", value: num(d.couponRedemptions), icon: Ticket, tone: "violet" },
      ],
    },
    {
      id: "wallet",
      title: "Saldo das carteiras",
      scope: "Posição atual · Produção (não depende do período)",
      tab: "carteira",
      items: [
        {
          label: "Saldo real dos clientes",
          value: brl(d.walletRealCents),
          hint: "Dinheiro já recebido, guardado na carteira",
          icon: Wallet,
          tone: "green",
        },
        {
          label: "Saldo promocional",
          value: brl(d.walletPromoCents),
          hint: "Bônus; não é dinheiro recebido",
          icon: Gift,
          tone: "gold",
        },
      ],
    },
    {
      id: "loyalty",
      title: "Fidelidade",
      scope: "Pontos em circulação: posição atual · Pontos ganhos: período",
      tab: "niveis",
      items: [
        {
          label: "Pontos em circulação",
          value: num(d.pointsOutstanding),
          icon: Coins,
          tone: "violet",
        },
        {
          label: `Pontos ganhos (${d.days} dias)`,
          value: num(d.pointsInPeriod),
          icon: Sparkles,
          tone: "pink",
        },
        { label: "Níveis ativos", value: num(d.activeTiers), icon: Layers, tone: "blue" },
        { label: "Benefícios ativos", value: num(d.activeBenefits), icon: Award, tone: "cyan" },
        { label: "Premiações ativas", value: num(d.activeMilestones), icon: Trophy, tone: "gold" },
      ],
    },
  ];
}

export function StatCard({ item }: { item: StatItem }) {
  const Icon = item.icon;
  return (
    <article className="dsx-stat !block min-w-0" data-tone={item.tone}>
      <span className="dsx-ico">
        <Icon className="size-4" />
      </span>
      <p className="mt-3 truncate text-lg font-semibold tabular-nums sm:text-2xl">{item.value}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">{item.label}</p>
      {item.hint && <p className="mt-1 text-xs text-muted-foreground/80">{item.hint}</p>}
    </article>
  );
}
