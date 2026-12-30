import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  Box,
  ShoppingCart,
  BadgePercent,
  Building2,
  CircleHelp,
  Gift,
  Heart,
  Home,
  LayoutDashboard,
  MessageCircle,
  Package,
  Settings,
  Shield,
  Trophy,
  Network,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { SiteHeader } from "@/components/site-header";
import { useAuth } from "@/lib/auth-context";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { sectionForPath, useSectionVisibility } from "@/lib/section-visibility";
import { getProxyQaAccess } from "@/lib/proxy.functions";
import {
  useAdminIdentity,
  useAdminIdentityPending,
  useAdminIdentityStatus,
} from "@/lib/use-admin-identity";
import { installViewModeGuard, useViewAsUserId, viewModeSupports } from "@/lib/view-mode";

const icons = {
  home: Home,
  "layout-dashboard": LayoutDashboard,
  package: Package,
  heart: Heart,
  wallet: Wallet,
  messages: MessageCircle,
  user: User,
  settings: Settings,
  shield: Shield,
  "circle-help": CircleHelp,
  gift: Gift,
  users: Users,
  "badge-percent": BadgePercent,
  trophy: Trophy,
  building: Building2,
  network: Network,
  activity: Activity,
  cart: ShoppingCart,
  box: Box,
};

const extraItems = [
  { id: "mentorias", label: "Minhas mentorias", route: "/dashboard/mentorias", icon_key: "users" },
  { id: "assets", label: "Central de ativos", route: "/dashboard/ativos", icon_key: "box" },
  { id: "benefits", label: "Benefícios", route: "/dashboard/beneficios", icon_key: "gift" },
  { id: "refer", label: "Indique e Ganhe", route: "/dashboard/indique-e-ganhe", icon_key: "users" },
  { id: "cashback", label: "Cashback", route: "/dashboard/cashback", icon_key: "badge-percent" },
  {
    id: "awards",
    label: "Pontos e premiações",
    route: "/dashboard/premiacoes",
    icon_key: "trophy",
  },
  { id: "supplier", label: "Sou fornecedor", route: "/dashboard/fornecedor", icon_key: "building" },
  { id: "proxy", label: "Minhas proxies", route: "/dashboard/proxy", icon_key: "network" },
  {
    id: "proxy-test",
    label: "Teste de proxy",
    route: "/dashboard/proxy/teste",
    icon_key: "activity",
  },
  { id: "proxy-buy", label: "Comprar proxy", route: "/proxy", icon_key: "cart" },
];

const PROXY_ORDER = ["/dashboard/proxy", "/dashboard/proxy/teste", "/proxy"];

function useMenuItems() {
  const { data } = useCustomerPortal();
  const base = data?.menu ?? [];
  const { isVisible } = useSectionVisibility();
  const routes = new Set(base.map((item) => item.route));
  // Itens inativos no "Menu do cliente" ou ocultos em "Visibilidade das seções" somem do painel.
  const list = [
    ...base.filter((item) => item.active !== false),
    ...extraItems.filter((item) => !routes.has(item.route)),
  ]
    .filter((item) => {
      const key = sectionForPath(item.route);
      return !key || isVisible(key);
    })
    // Itens de Proxy ficam juntos no fim, na ordem: Minhas proxies, Teste de proxy, Comprar proxy.
    .sort(
      (a, b) =>
        Number(PROXY_ORDER.indexOf(a.route) >= 0) - Number(PROXY_ORDER.indexOf(b.route) >= 0) ||
        PROXY_ORDER.indexOf(a.route) - PROXY_ORDER.indexOf(b.route),
    );
  // Central de ativos logo depois de Painel.
  const ai = list.findIndex((i) => i.route === "/dashboard/ativos");
  if (ai >= 0) {
    const a = list.splice(ai, 1)[0]!;
    const pi = list.findIndex((i) => i.route === "/dashboard");
    list.splice(pi >= 0 ? pi + 1 : 0, 0, a);
  }
  return list;
}

function NavLinks({ orientation }: { orientation: "sidebar" | "top" }) {
  const location = useLocation();
  const items = useMenuItems();
  // No celular, a faixa rola só na horizontal até a aba atual — também depois que o menu termina de carregar.
  useEffect(() => {
    if (orientation !== "top") return;
    const strip = document.querySelector<HTMLElement>("[data-account-strip]");
    const item = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (strip && item)
      strip.scrollLeft = item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2;
  }, [orientation, location.pathname, items.length]);
  return (
    <>
      {items.map((item) => {
        const Icon = icons[item.icon_key as keyof typeof icons] ?? LayoutDashboard;
        // Item mais específico vence (ex.: Teste de proxy não acende Minhas proxies).
        const matches = (r: string) =>
          r === "/" || r === "/dashboard"
            ? location.pathname === r
            : location.pathname === r || location.pathname.startsWith(r + "/");
        const active =
          matches(item.route) &&
          !items.some(
            (o) =>
              o.route.length > item.route.length &&
              o.route.startsWith(item.route) &&
              matches(o.route),
          );
        return (
          <Link
            key={item.id}
            to={item.route}
            activeOptions={{ exact: true, includeSearch: false }}
            aria-current={active ? "page" : undefined}
            className={`acct-link ${orientation === "sidebar" ? "w-full" : ""}`}
          >
            <span className="acct-ico">
              <Icon className="size-4" />
            </span>
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </>
  );
}

/** Menu "Minha conta" único: usado no painel e na /proxy para clientes logados. */
export function CustomerAccountNav({
  children,
  viewMode = false,
}: {
  children: ReactNode;
  viewMode?: boolean;
}) {
  return (
    <>
      <div className={`acct-strip sticky z-30 lg:hidden ${viewMode ? "top-[41px]" : "top-20"}`}>
        <nav
          data-account-strip
          aria-label="Navegação da área do cliente"
          className="relative flex gap-1 overflow-x-auto px-4 py-2 sm:px-6"
        >
          <NavLinks orientation="top" />
        </nav>
      </div>
      <div className="acct-stage mx-auto flex w-full max-w-7xl gap-8 p-4 sm:p-6 lg:p-8">
        <aside className="hidden w-60 shrink-0 lg:block">
          <div className={`acct-side sticky ${viewMode ? "top-16" : "top-28"}`}>
            <p className="acct-side-title">Minha conta</p>
            <nav aria-label="Navegação da área do cliente" className="flex flex-col gap-1">
              <NavLinks orientation="sidebar" />
            </nav>
          </div>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </>
  );
}

export function DashboardShell() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { data: portal } = useCustomerPortal(Boolean(user));
  const location = useLocation();
  const viewAs = useViewAsUserId();
  useEffect(() => {
    if (viewAs) installViewModeGuard();
  }, [viewAs]);
  const checkProxyAccess = useServerFn(getProxyQaAccess);
  const proxyRoute = location.pathname.startsWith("/dashboard/proxy");
  const proxyAccess = useQuery({
    queryKey: ["proxy-preview-access", user?.id],
    queryFn: () => checkProxyAccess(),
    enabled: Boolean(user && proxyRoute),
    staleTime: 0,
    refetchOnMount: "always",
    retry: 1,
  });
  // Contas QA/sandbox marcadas no banco não passam pela exigência de CPF/celular.
  const qaAccount = Boolean(portal?.profile?.is_qa_account);
  // Equipe administrativa (papel confirmado no servidor) não precisa de CPF/celular de cliente.
  const identity = useAdminIdentity();
  const identityPending = useAdminIdentityPending();
  // Falha ao confirmar o papel não é "não é admin": não redireciona para completar cadastro.
  const identityError = useAdminIdentityStatus().isError;
  // A prévia administrativa da Proxy não depende dos dados comerciais do perfil do cliente.
  // O SectionGate e esta consulta validam o papel e o estado da conta no servidor.
  const proxyPreview = proxyRoute && proxyAccess.data?.mode != null;
  const incomplete = Boolean(
    portal?.profile &&
    !qaAccount &&
    !proxyPreview &&
    !identityPending &&
    !identityError &&
    !identity.isAdmin &&
    portal.profile.phone.replace(/\D/g, "").length < 8,
  );

  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/login", replace: true });
  }, [loading, user, navigate]);
  useEffect(() => {
    if (!loading && user && incomplete && location.pathname !== "/dashboard/completar-cadastro")
      void navigate({ to: "/dashboard/completar-cadastro", replace: true });
  }, [loading, user, incomplete, location.pathname, navigate]);

  if (loading || !user || (proxyRoute && proxyAccess.isPending))
    return (
      <div className="min-h-screen bg-background p-6">
        <Skeleton className="mx-auto h-[70vh] max-w-7xl" />
      </div>
    );

  if (viewAs) {
    const name = portal?.profile?.display_name || portal?.profile?.username || "cliente";
    return (
      <div className="min-h-screen bg-background text-foreground">
        <CustomerAccountNav viewMode>
          {viewModeSupports(location.pathname) ? (
            <Outlet />
          ) : (
            <div className="rounded-2xl border border-border bg-card p-8 text-center">
              <p className="font-display text-lg font-bold">
                Esta página não aparece no modo visualização
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Ela mostra dados protegidos ou ações do cliente. Use o menu ao lado para ver Início,
                Pedidos, Carteira, Favoritos, Suporte, Benefícios e Perfil.
              </p>
            </div>
          )}
        </CustomerAccountNav>
      </div>
    );
  }

  if (incomplete) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <SiteHeader />
        <div className="border-b border-border bg-accent/40">
          <p className="mx-auto max-w-7xl px-4 py-3 text-sm text-muted-foreground sm:px-6 lg:px-8">
            Complete o celular abaixo para liberar todas as áreas da sua conta.
          </p>
        </div>
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <CustomerAccountNav>
        <Outlet />
      </CustomerAccountNav>
    </div>
  );
}

export function DashboardPageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="acct-head mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div className="relative">
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}
