import { Link } from "@tanstack/react-router";
import {
  CircleHelp,
  Heart,
  Instagram,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Moon,
  Network,
  Package,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sun,
  User,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FrancoBrand } from "@/components/franco-brand";
import { MobileNavigation } from "@/components/mobile-navigation";
import { useAuth } from "@/lib/auth-context";
import { useCart } from "@/lib/cart-context";
import { useBmCart } from "@/lib/bm-cart";
import { useTheme } from "@/lib/theme-context";
import { MainNavigation } from "@/components/main-navigation";
import { useSiteLinks } from "@/lib/site-config";
import { useAdminIdentity } from "@/lib/use-admin-identity";
import { useSectionVisibility } from "@/lib/section-visibility";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { AdminRoleBadge } from "@/components/admin-badge";
import { SupplierBadge, useSupplierStatus } from "@/components/supplier-badge";
import { NotificationBell } from "@/components/notification-bell";
import { useViewAsUserId } from "@/lib/view-mode";
import { VIEW_READ_ONLY } from "@/lib/storefront-view-policy";
import { useStorefrontView } from "@/lib/use-storefront-view";

export function SiteHeader() {
  const viewAs = useViewAsUserId();
  const customerView = useStorefrontView();
  const { user, signOut } = useAuth();
  const { count: productCount, setOpen } = useCart();
  const { lines: bmLines } = useBmCart();
  const count = productCount + bmLines.length;
  const { theme, toggle } = useTheme();
  const platformLinks = useSiteLinks();
  const identity = useAdminIdentity();
  const isSupplier = useSupplierStatus();
  const { isVisible: v } = useSectionVisibility();
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-xl">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-5 lg:px-8">
        <div className="flex min-w-0 items-center gap-1 lg:gap-3">
          <div className="xl:hidden">
            <MobileNavigation />
          </div>
          <FrancoBrand compact />
        </div>
        <MainNavigation />
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          {platformLinks.instagram && v("link.instagram") && (
            <a
              href={platformLinks.instagram}
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram Franco Contingência"
              className="hidden text-muted-foreground hover:text-foreground sm:block"
            >
              <Instagram className="size-4" />
            </a>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
            onClick={toggle}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={Boolean(viewAs)}
            title={viewAs ? VIEW_READ_ONLY : undefined}
            aria-label={`Carrinho com ${count} itens`}
            onClick={() => setOpen(true)}
            className="relative"
          >
            <ShoppingBag />
            <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              {count}
            </span>
          </Button>
          {user && !viewAs && <NotificationBell />}
          {user && !viewAs && v("dashboard.carteira") && <HeaderBalance />}
          {viewAs ? (
            <Button asChild variant="outline" size="sm">
              <Link to="/dashboard">
                <User className="size-4" />
                <span className="hidden sm:inline">
                  {customerView.data?.profile.username ?? "Cliente"}
                </span>
              </Link>
            </Button>
          ) : user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  title={identity.label ?? "Minha conta"}
                  aria-label={
                    identity.label
                      ? `Abrir menu da conta — ${identity.label}`
                      : "Abrir menu da conta"
                  }
                  className={
                    identity.isSuperAdmin
                      ? "relative border-gold/70 ring-2 ring-gold/60"
                      : isSupplier
                        ? "supplier-ring relative border-success/70 ring-2 ring-success/60"
                        : undefined
                  }
                >
                  <Avatar className="size-7">
                    <AvatarFallback>{user.email?.slice(0, 2).toUpperCase() ?? "FC"}</AvatarFallback>
                  </Avatar>
                  {!identity.isSuperAdmin && isSupplier && (
                    <span
                      aria-hidden
                      className="absolute -right-1 -top-1 grid size-3.5 place-items-center rounded-full bg-success text-[8px] font-bold text-background"
                    >
                      ✓
                    </span>
                  )}
                  {identity.isSuperAdmin && (
                    <span
                      aria-hidden
                      className="absolute -right-1 -top-1 grid size-3.5 place-items-center rounded-full bg-gold text-[8px] font-bold text-background"
                    >
                      ★
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="space-y-1">
                  <span className="block truncate font-medium">{user.email}</span>
                  {identity.label && (
                    <AdminRoleBadge level={identity.isSuperAdmin ? "super_admin" : "admin"} />
                  )}
                  {isSupplier && <SupplierBadge />}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {identity.isAdmin && (
                  <>
                    <DropdownMenuItem asChild>
                      <Link to="/admin">
                        <ShieldCheck className={identity.isSuperAdmin ? "text-gold" : undefined} />{" "}
                        Painel Administrativo
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem asChild>
                  <Link to="/">
                    <Instagram /> Início
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/dashboard">
                    <LayoutDashboard /> Painel
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/dashboard/pedidos">
                    <Package /> Meus pedidos
                  </Link>
                </DropdownMenuItem>
                {v("dashboard.favoritos") && (
                  <DropdownMenuItem asChild>
                    <Link to="/dashboard/favoritos">
                      <Heart /> Favoritos
                    </Link>
                  </DropdownMenuItem>
                )}
                {v("dashboard.carteira") && (
                  <DropdownMenuItem asChild>
                    <Link to="/dashboard/carteira">
                      <Wallet /> Carteira
                    </Link>
                  </DropdownMenuItem>
                )}
                {v("dashboard.proxy") && (
                  <DropdownMenuItem asChild>
                    <Link to="/dashboard/proxy">
                      <Network /> Minhas proxies
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link to="/dashboard/suporte">
                    <MessageCircle /> Mensagens/Suporte
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/dashboard/perfil">
                    <User /> Meu perfil
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/dashboard/configuracoes">
                    <Settings /> Configurações
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/dashboard/seguranca">
                    <Shield /> Segurança
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/dashboard/ajuda">
                    <CircleHelp /> Ajuda
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void signOut()}>
                  <LogOut /> Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <Button asChild variant="outline" size="sm" className="ml-1 h-9 px-3 sm:h-10 sm:px-4">
                <Link to="/login">Entrar</Link>
              </Button>
              <Button
                asChild
                size="sm"
                className="ml-1 hidden h-9 px-3 min-[400px]:inline-flex sm:h-10 sm:px-4"
              >
                <Link to="/cadastro">Criar conta</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/** Saldo da carteira real (mesma fonte da página Carteira). */
function HeaderBalance() {
  const { data, isLoading, isError } = useCustomerPortal();
  const last = data?.wallet?.[0];
  const cents = (last?.real_balance_after_cents ?? 0) + (last?.promo_balance_after_cents ?? 0);
  const label = isLoading
    ? "…"
    : isError
      ? "—"
      : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    <Link
      to="/dashboard/carteira"
      aria-label={`Saldo da carteira: ${label}`}
      className="mr-1 hidden flex-col items-end rounded-md border border-border bg-surface px-2.5 py-1 leading-tight hover:border-brand-light sm:flex"
    >
      <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
        Saldo
      </span>
      <span className="font-mono text-xs font-bold">{label}</span>
    </Link>
  );
}
