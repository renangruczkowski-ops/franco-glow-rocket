import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  BadgePercent,
  Banknote,
  Boxes,
  ChevronLeft,
  CreditCard,
  Database,
  FileText,
  Gift,
  Handshake,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutTemplate,
  Menu,
  Moon,
  Package,
  Plug,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  LifeBuoy,
  MessageSquare,
  ShoppingBag,
  Sun,
  Tags,
  Truck,
  UserCog,
  Users,
  Wallet,
  Webhook,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Eye, Network, RefreshCw, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { getAdminOverview } from "@/lib/admin.functions";
import { getSupportUnread } from "@/lib/admin-crm.functions";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { AdminRoleBadge } from "@/components/admin-badge";
import { AdminGlobalSearch, AdminNotifications } from "@/components/admin-command";

type Item = { label: string; to: string; tab?: string; icon: LucideIcon; keywords?: string };

export const ADMIN_GROUPS: Array<{ group: string; items: Item[] }> = [
  {
    group: "Visão geral",
    items: [
      { label: "Painel", to: "/admin", icon: LayoutDashboard, keywords: "dashboard métricas" },
      {
        label: "Analytics",
        to: "/admin/analytics",
        icon: Activity,
        keywords: "franco analytics visitas funil utm",
      },
      {
        label: "Comportamento dos visitantes",
        to: "/admin/comportamento",
        icon: Activity,
        keywords: "cliques navegação sessões funil eventos",
      },
    ],
  },
  /* Um item por página: as abas internas (categorias, carteiras, cupons…) ficam dentro da própria tela. */
  {
    group: "Loja",
    items: [
      {
        label: "Produtos e categorias",
        to: "/admin/produtos",
        icon: ShoppingBag,
        keywords: "preço item catálogo categorias ordem visível menu",
      },
      {
        label: "BMs com Gastos",
        to: "/admin/bms",
        icon: Database,
        keywords: "bms estoque bm com gastos",
      },
      {
        label: "Ver vitrine BMs",
        to: "/bms-com-gastos",
        icon: Eye,
        keywords: "bms com gastos vitrine oculta prévia ativos",
      },
      {
        label: "Sincronização Notion",
        to: "/admin/notion",
        icon: RefreshCw,
        keywords: "notion sincronização bms base contingencia",
      },
      {
        label: "Estoque",
        to: "/admin/estoque",
        icon: Boxes,
        keywords: "inventário lotes unidades bm google perfil facebook vendida importar",
      },
      { label: "Pedidos", to: "/admin/pedidos", icon: Package, keywords: "entregas vendas" },
      {
        label: "Proxy",
        to: "/admin/proxy",
        icon: Network,
        keywords: "proxy planos assinaturas finalidades",
      },
      {
        label: "SMS Brasil",
        to: "/admin/sms",
        icon: MessageSquare,
        keywords: "sms brasil grizzly ativações códigos",
      },
    ],
  },
  {
    group: "Clientes",
    items: [
      {
        label: "Clientes",
        to: "/admin/clientes",
        icon: Users,
        keywords: "usuários bloquear crm ficha",
      },
      {
        label: "Suporte",
        to: "/admin/suporte",
        icon: LifeBuoy,
        keywords: "chamados atendimento tickets faq",
      },
      {
        label: "Financeiro",
        to: "/admin/financeiro",
        icon: Wallet,
        keywords:
          "carteiras saldo extrato pontos fidelidade níveis pagamentos pix paypal binance recargas bônus cupons desconto",
      },
      {
        label: "Cobranças PIX",
        to: "/admin/cobrancas-pix",
        icon: Wallet,
        keywords: "pix sicoob txid cobrança qr code pagamento",
      },
      {
        label: "Binance Pay (USDT)",
        to: "/admin/binance",
        icon: Wallet,
        keywords: "binance cripto usdt cotação pagamento recarga",
      },
      {
        label: "Parcerias e afiliados",
        to: "/admin/parcerias",
        icon: Handshake,
        keywords: "afiliados indicações parceiros multilogin",
      },
    ],
  },
  {
    group: "Conteúdo",
    items: [
      {
        label: "Banners da Home (visitantes)",
        to: "/admin/banners-home",
        icon: LayoutTemplate,
        keywords: "carrossel banners home visitante",
      },
      {
        label: "Banners do cliente logado",
        to: "/admin/conteudo",
        icon: LayoutTemplate,
        keywords: "banners promocionais cliente logado",
      },
      {
        label: "Visibilidade das seções",
        to: "/admin/visibilidade",
        icon: Eye,
        keywords: "ocultar mostrar seções menu switch visível",
      },
      {
        label: "Avaliações e perguntas",
        to: "/admin/avaliacoes",
        icon: MessageSquare,
        keywords: "avaliações notas comentários perguntas respostas moderação",
      },
    ],
  },
  {
    group: "Aparência",
    items: [
      {
        label: "Destaques de Ofertas",
        to: "/admin/aparencia-ofertas",
        icon: SlidersHorizontal,
        keywords: "carrossel animação velocidade direção ofertas aparência",
      },
    ],
  },
  {
    group: "Sistema",
    items: [
      {
        label: "Integrações",
        to: "/admin/integracoes",
        icon: Plug,
        keywords: "fornecedores cnpj aprovação apis proxy gmail tiktok",
      },
      {
        label: "Configurações do site",
        to: "/admin/configuracoes",
        icon: Settings,
        keywords: "home cms textos links whatsapp notion menu do cliente conteúdos sistema saúde",
      },
      {
        label: "Central de Logs",
        to: "/admin/logs",
        icon: ScrollText,
        keywords: "auditoria logs login atividades contas super admin",
      },
      {
        label: "Controle de administradores",
        to: "/admin/seguranca",
        tab: "admins",
        icon: UserCog,
        keywords: "administradores admin equipe promover remover funções permissões papéis",
      },
      {
        label: "Segurança e logs",
        to: "/admin/seguranca",
        icon: Shield,
        keywords: "administradores permissões papéis logs auditoria sessões 2fa",
      },
    ],
  },
];

/** Permissão mínima para abrir cada tela do Admin (espelha as checagens do servidor). */
export const ADMIN_PATH_PERMISSIONS: Record<string, string[]> = {
  "/admin/aparencia-ofertas": ["content:write"],
  "/admin": ["dashboard:read"],
  "/admin/analytics": ["analytics:read"],
  "/admin/comportamento": ["analytics:read"],
  "/admin/produtos": ["catalog:read"],
  "/admin/estoque": ["inventory:read"],
  "/admin/estoque-bms": ["inventory:read"],
  "/admin/controle-interno": ["inventory:read"],
  "/admin/pedidos": ["orders:read"],
  "/admin/clientes": ["customers:read"],
  "/admin/suporte": ["support:read", "support:write"],
  "/admin/financeiro": ["finance:read"],
  "/admin/cobrancas-pix": ["finance:read"],
  "/admin/binance": ["finance:read"],
  "/admin/bms": ["catalog:read"],
  "/admin/notion": ["content:write"],
  "/admin/integracoes": ["integrations:read"],
  "/admin/configuracoes": ["cms:read"],
  "/admin/banners-home": ["cms:read"],
  "/admin/conteudo": ["cms:read"],
  "/admin/avaliacoes": ["cms:read"],
  "/admin/proxy": ["catalog:read"],
  "/admin/sms": ["finance:read"],
  "/admin/visibilidade": ["content:write"],
  "/admin/parcerias": ["partners:write"],
  "/admin/seguranca": ["security:read"],
  "/admin/logs": ["super_admin:only"],
};
export function canOpenAdminPath(permissions: string[], path: string) {
  if (permissions.includes("*")) return true;
  const key = Object.keys(ADMIN_PATH_PERMISSIONS)
    .filter((k) => path === k || (k !== "/admin" && path.startsWith(`${k}/`)))
    .sort((a, b) => b.length - a.length)[0];
  const need = key ? ADMIN_PATH_PERMISSIONS[key]! : [];
  return !key || need.some((n) => permissions.includes(n));
}

export function AdminShell() {
  const { user, loading: authLoading } = useAuth();
  const fetchOverview = useServerFn(getAdminOverview);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => fetchOverview(),
    enabled: Boolean(user),
  });
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem("franco-admin-sidebar") === "collapsed");
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem("franco-admin-sidebar", next ? "collapsed" : "expanded");
      return next;
    });

  useEffect(() => {
    if (!authLoading && !user) {
      window.sessionStorage.setItem(
        "franco-login-destination",
        location.pathname.startsWith("/admin") ? location.pathname : "/admin",
      );
      void navigate({ to: "/login", replace: true });
    }
  }, [authLoading, user, navigate, location.pathname]);
  useEffect(() => {
    if (data && !data.authorized) void navigate({ to: "/dashboard", replace: true });
  }, [data, navigate]);
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.searchStr]);

  if (authLoading || !user || isLoading)
    return (
      <div className="min-h-screen bg-background p-6">
        <Skeleton className="mx-auto h-[75vh] max-w-7xl" />
      </div>
    );
  if (isError)
    return (
      <AdminNotice
        title="Acesso administrativo indisponível"
        description="Entre novamente e tente acessar o painel."
      />
    );
  if (!data?.authorized)
    return (
      <AdminNotice
        title="Acesso restrito"
        description="Sua conta não possui uma função administrativa."
      />
    );
  const superAdmin = data.roles.includes("super_admin");
  const permissions = data.permissions ?? [];
  if (data.mfaRequired)
    return (
      <AdminNotice
        title="Verificação em duas etapas obrigatória"
        description="Ative e confirme o autenticador na área de Segurança antes de abrir o Admin."
        action={
          <Button asChild>
            <Link to="/dashboard/seguranca">Ir para Segurança</Link>
          </Button>
        }
      />
    );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden border-r border-border bg-surface transition-[width] lg:flex lg:flex-col ${collapsed ? "w-[76px]" : "w-64"}`}
      >
        <AdminSidebar
          collapsed={collapsed}
          superAdmin={superAdmin}
          permissions={permissions}
          onToggle={toggleCollapsed}
        />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 border-border bg-surface p-0">
          <AdminSidebar collapsed={false} superAdmin={superAdmin} permissions={permissions} />
        </SheetContent>
      </Sheet>

      <div className={collapsed ? "lg:pl-[76px]" : "lg:pl-64"}>
        <AdminTopbar onOpenMenu={() => setMobileOpen(true)} superAdmin={superAdmin} />
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          {canOpenAdminPath(permissions, location.pathname) ? (
            <Outlet />
          ) : (
            <div className="rounded-lg border border-border bg-surface p-8 text-center">
              <h1 className="font-display text-xl font-bold">Acesso restrito</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Seu cargo não tem permissão para abrir esta área.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

/** Contador de chamados não lidos do atendente (só consulta com permissão de suporte; 30s, sem recarregar). */
export function useSupportUnread(enabled: boolean) {
  const fetchUnread = useServerFn(getSupportUnread);
  return useQuery({
    queryKey: ["admin-support-unread"],
    queryFn: () => fetchUnread(),
    enabled,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: 1,
    retryDelay: 1000,
    throwOnError: false,
  });
}

function AdminSidebar({
  collapsed,
  onToggle,
  superAdmin = false,
  permissions = [],
}: {
  collapsed: boolean;
  onToggle?: () => void;
  superAdmin?: boolean;
  permissions?: string[];
}) {
  const unread = useSupportUnread(
    canOpenAdminPath(permissions, "/admin/suporte") &&
      (permissions.includes("*") || permissions.includes("support:read")),
  );
  const unreadCount = unread.data?.count;
  const [query, setQuery] = useState("");
  const location = useLocation();
  // Um único item ativo: caminho + aba exata; abas sem item próprio caem no item padrão da tela.
  const activeKey = useMemo(() => {
    const tab = new URLSearchParams(location.searchStr).get("tab") ?? "";
    const all = ADMIN_GROUPS.flatMap((g) => g.items);
    const onPath = all.filter((i) =>
      i.to === "/admin"
        ? location.pathname === "/admin"
        : location.pathname === i.to || location.pathname.startsWith(`${i.to}/`),
    );
    const hit =
      onPath.find((i) => i.tab && i.tab === tab) ??
      onPath.find((i) => !i.tab) ??
      (tab === "" || !onPath.some((i) => i.tab === tab) ? onPath[0] : undefined);
    return hit ? `${hit.label}-${hit.to}` : "";
  }, [location.pathname, location.searchStr]);
  const groups = useMemo(() => {
    const term = query.trim().toLowerCase();
    const allowed = ADMIN_GROUPS.map((g) => ({
      group: g.group,
      items: g.items.filter((i) => canOpenAdminPath(permissions, i.to)),
    })).filter((g) => g.items.length > 0);
    if (!term) return allowed;
    return allowed
      .map((group) => ({
        group: group.group,
        items: group.items.filter((item) =>
          `${item.label} ${item.keywords ?? ""} ${group.group}`.toLowerCase().includes(term),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [query, permissions]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-border px-4 py-4">
        <div className="grid size-9 shrink-0 place-items-center rounded-md bg-linear-to-br from-brand to-brand-light text-background">
          <ShieldCheck className="size-5" />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-semibold tracking-wide">
              FRANCO ADMIN
            </p>
            <p className="truncate text-xs text-muted-foreground">Administração</p>
            {superAdmin && <AdminRoleBadge level="super_admin" className="mt-1" />}
          </div>
        )}
        {onToggle && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            onClick={onToggle}
          >
            <ChevronLeft
              className={`size-4 transition-transform ${collapsed ? "rotate-180" : ""}`}
            />
          </Button>
        )}
      </div>

      {!collapsed && (
        <div className="relative px-4 py-3">
          <Search className="absolute left-7 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Busca rápida"
            aria-label="Busca rápida no Admin"
            className="h-9 pl-9"
          />
        </div>
      )}

      <nav aria-label="Navegação administrativa" className="flex-1 overflow-y-auto px-2 pb-6">
        {groups.map((group) => (
          <div key={group.group} className="mt-3">
            {!collapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.group}
              </p>
            )}
            <ul className="grid gap-0.5">
              {group.items.map((item) => {
                const active = activeKey === `${item.label}-${item.to}`;
                const Icon = item.icon;
                return (
                  <li key={`${item.label}-${item.to}-${item.tab ?? ""}`}>
                    <Link
                      to={item.to}
                      {...(item.tab ? { search: { tab: item.tab } } : {})}
                      activeOptions={{ exact: true, includeSearch: true }}
                      aria-current={active ? "page" : undefined}
                      title={item.label}
                      className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"} ${collapsed ? "justify-center" : ""}`}
                    >
                      {(() => {
                        const hot =
                          item.to === "/admin/suporte" &&
                          unreadCount !== undefined &&
                          unreadCount > 0;
                        return (
                          <>
                            <span className="relative shrink-0">
                              <Icon className={`size-4 ${hot ? "text-destructive" : ""}`} />
                              {hot && collapsed && (
                                <span
                                  className="absolute -right-1.5 -top-1.5 size-2 rounded-full bg-destructive"
                                  aria-hidden
                                />
                              )}
                            </span>
                            {!collapsed && (
                              <span
                                className={`truncate ${hot ? "font-semibold text-foreground" : ""}`}
                              >
                                {item.label}
                              </span>
                            )}
                            {hot && unreadCount !== undefined && (
                              <span
                                className={`${collapsed ? "sr-only" : "ml-auto"} rounded-full bg-destructive px-1.5 py-0.5 text-[11px] font-bold leading-none text-destructive-foreground`}
                                aria-label={`${unreadCount} ${unreadCount === 1 ? "chamado não lido" : "chamados não lidos"}`}
                              >
                                {unreadCount > 99 ? "99+" : unreadCount}
                              </span>
                            )}
                            {item.to === "/admin/suporte" && unread.isError && (
                              <span
                                className="ml-auto text-warning"
                                title="Não foi possível atualizar chamados não lidos"
                                aria-label="Contagem de chamados indisponível"
                              >
                                !
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {groups.length === 0 && !collapsed && (
          <p className="px-3 py-6 text-sm text-muted-foreground">Nada encontrado.</p>
        )}
      </nav>
    </div>
  );
}

function AdminTopbar({ onOpenMenu, superAdmin }: { onOpenMenu: () => void; superAdmin: boolean }) {
  const { theme, toggle } = useTheme();
  const { user } = useAuth();
  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-8">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        aria-label="Abrir menu do Admin"
        onClick={onOpenMenu}
      >
        <Menu className="size-5" />
      </Button>
      <p className="hidden font-display text-sm font-semibold min-[420px]:block lg:hidden">
        FRANCO ADMIN
      </p>
      <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
        <AdminGlobalSearch />
        <AdminNotifications />
        <Button asChild size="sm" className="whitespace-nowrap">
          <Link to="/bms-com-gastos">
            <Eye className="size-4" />
            Vitrine BMs
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
          <Link to="/">Ver site</Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="whitespace-nowrap">
          <Link to="/dashboard">Área do cliente</Link>
        </Button>
        <Button variant="ghost" size="icon" aria-label="Alternar tema" onClick={toggle}>
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
        <div className="flex min-w-0 items-center gap-2">
          {superAdmin && (
            <span className="hidden md:block">
              <AdminRoleBadge level="super_admin" />
            </span>
          )}
          <span className="hidden max-w-[180px] truncate text-sm text-muted-foreground lg:block">
            {user?.email}
          </span>
          <span
            title={superAdmin ? "Super Admin" : "Administrador"}
            className={`grid size-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold ${superAdmin ? "ring-2 ring-gold/70" : "ring-1 ring-border"}`}
          >
            {user?.email?.slice(0, 2).toUpperCase() ?? "FC"}
          </span>
        </div>
      </div>
    </header>
  );
}

function AdminNotice({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen place-items-center bg-background px-5 text-foreground">
      <div className="max-w-lg text-center">
        <ShieldCheck className="mx-auto size-10 text-brand-light" />
        <h1 className="mt-5 font-display text-3xl font-semibold">{title}</h1>
        <p className="mt-3 text-muted-foreground">{description}</p>
        {action && <div className="mt-6">{action}</div>}
      </div>
    </div>
  );
}
