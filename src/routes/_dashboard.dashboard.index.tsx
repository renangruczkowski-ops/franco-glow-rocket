import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Box,
  Coins,
  Gift,
  Globe,
  Package,
  PiggyBank,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardNotifications } from "@/components/dashboard-notifications";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { sectionForPath, useSectionVisibility } from "@/lib/section-visibility";

const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export const Route = createFileRoute("/_dashboard/dashboard/")({
  head: () => ({
    meta: [
      { title: "Painel do cliente | Franco Contingência" },
      { name: "description", content: "Resumo da conta, compras, saldo e benefícios Franco." },
      { property: "og:title", content: "Painel do cliente | Franco Contingência" },
      { property: "og:description", content: "Sua central segura na Franco Contingência." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DashboardHome,
});

function DashboardHome() {
  const { data, isLoading } = useCustomerPortal();
  const { isVisible } = useSectionVisibility();
  const showShop = isVisible("loja");
  if (isLoading || !data) return <Skeleton className="h-[65vh] w-full" />;
  const { metrics, profile } = data;
  const start = metrics.currentTier?.threshold_cents ?? 0;
  const end = metrics.nextTier?.threshold_cents ?? Math.max(start, metrics.eligibleSpentCents);
  const progress =
    end === start
      ? 100
      : Math.max(0, Math.min(100, ((metrics.eligibleSpentCents - start) / (end - start)) * 100));
  const firstName = profile?.display_name?.split(" ")[0] ?? profile?.username ?? "cliente";
  const wallet = money(metrics.walletRealCents + metrics.walletPromoCents);
  const cards = [
    [TrendingUp, "Total gasto", money(metrics.totalSpentCents), "violet"],
    [Package, "Total de pedidos", String(metrics.totalOrders), "blue"],
    [Box, "Ativos comprados", String(metrics.productsBought), "cyan"],
    [Wallet, "Saldo da carteira", wallet, "green"],
    [Star, "Nível atual", metrics.currentTier?.name ?? "Sem nível", "gold"],
    [PiggyBank, "Economia com benefícios", money(metrics.savingsCents), "pink"],
    [Sparkles, "Pontos Franco", String(metrics.pointsBalance), "violet"],
    [Coins, "Cashback acumulado", money(metrics.cashbackEarnedCents), "gold"],
  ] as const;
  const shortcuts = (
    [
      [Box, "Central de ativos", "/dashboard/ativos", "cyan"],
      [Package, "Meus pedidos", "/dashboard/pedidos", "blue"],
      [Wallet, "Adicionar saldo", "/dashboard/carteira", "green"],
      [Globe, "Minhas proxies", "/dashboard/proxy", "violet"],
      [Gift, "Benefícios", "/dashboard/beneficios", "pink"],
      [ShieldCheck, "Segurança", "/dashboard/seguranca", "gold"],
    ] as const
  ).filter(([, , to]) => {
    const k = sectionForPath(to);
    return !k || isVisible(k);
  });
  return (
    <>
      <section className="dsx-hero">
        <div className="relative z-10 max-w-2xl">
          <p className="dsx-kicker">// Painel do cliente</p>
          <h1 className="mt-2 font-display text-3xl font-bold leading-tight sm:text-4xl">
            Olá, <span className="dsx-grad">{firstName}</span>
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">
            Bem-vindo de volta. Aqui está o resumo da sua conta, seus ativos e seus atalhos.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {showShop && (
              <Button asChild>
                <Link
                  to="/loja"
                  search={{ categoria: "", q: "", ordem: "vendas", estoque: false, pagina: 1 }}
                >
                  <ShoppingBag /> Comprar ativos
                </Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link to="/dashboard/ativos">
                <Box /> Central de ativos
              </Link>
            </Button>
          </div>
        </div>
        <div className="dsx-hero-side" aria-label="Resumo rápido">
          <div className="dsx-float">
            <small>Saldo da carteira</small>
            <b>{wallet}</b>
          </div>
          <div className="dsx-float">
            <small>Ativos comprados</small>
            <b>{metrics.productsBought}</b>
          </div>
          <div className="dsx-float">
            <small>Nível atual</small>
            <b>{metrics.currentTier?.name ?? "Sem nível"}</b>
          </div>
        </div>
      </section>

      <section className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map(([I, label, value, tone], i) => (
          <div
            key={label}
            className="dsx-stat flex-col items-start sm:flex-row sm:items-center"
            data-tone={tone}
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <span className="dsx-ico">
              <I className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="mt-1 truncate font-display text-xl font-bold">{value}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_.8fr]">
        <div className="dsx-panel">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="dsx-kicker">Seu nível</p>
              <h2 className="mt-2 font-display text-3xl font-bold">
                {metrics.currentTier?.name ?? "Comece sua jornada"}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {money(metrics.eligibleSpentCents)} em compras elegíveis pagas
              </p>
            </div>
            <span className="dsx-ico dsx-ico-lg" data-tone="gold">
              <Gift className="size-5" />
            </span>
          </div>
          <Progress value={progress} className="mt-6 h-3" />
          <div className="mt-3 flex justify-between text-xs text-muted-foreground">
            <span>{Math.round(progress)}%</span>
            <span>
              {metrics.nextTier
                ? `Faltam ${money(Math.max(0, metrics.nextTier.threshold_cents - metrics.eligibleSpentCents))}`
                : "Nível máximo alcançado"}
            </span>
          </div>
          {isVisible("dashboard.beneficios") ? (
            <Button asChild variant="outline" className="mt-6">
              <Link to="/dashboard/beneficios">
                Ver meus benefícios <ArrowRight />
              </Link>
            </Button>
          ) : null}
        </div>
        <div className="dsx-panel">
          <p className="dsx-kicker">Atalhos</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {shortcuts.map(([I, label, to, tone]) => (
              <Link key={label} to={to} className="dsx-short" data-tone={tone}>
                <span className="dsx-ico">
                  <I className="size-4" />
                </span>
                <span className="text-xs font-semibold leading-tight">{label}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      <section className="mt-5">
        <DashboardNotifications />
      </section>
    </>
  );
}
