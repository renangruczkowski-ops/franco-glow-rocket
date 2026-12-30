import { type ReactNode, useEffect } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { ArrowLeft, Eye, Store } from "lucide-react";
import { Button } from "./ui/button";
import { installViewModeGuard, useViewAsUserId, viewModeSupports } from "@/lib/view-mode";
import { isViewStorePath } from "@/lib/storefront-view-policy";
import { useStorefrontView } from "@/lib/use-storefront-view";
import { useAuth } from "@/lib/auth-context";

export function StorefrontViewShell({ children }: { children: ReactNode }) {
  const id = useViewAsUserId();
  const { pathname } = useLocation();
  const customer = useStorefrontView();
  const { user, loading } = useAuth();
  useEffect(() => {
    if (id) installViewModeGuard();
  }, [id]);
  if (!id) return <>{children}</>;
  const store = isViewStorePath(pathname);
  return (
    <>
      <div
        data-view-allow
        role="status"
        className="sticky top-0 z-[70] border-b border-primary/40 bg-background px-4 py-3 text-sm text-foreground"
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <p className="flex flex-wrap items-center gap-1">
            <Eye className="mr-1 size-4 text-primary" />
            <b>Modo visualização</b> · conta de{" "}
            <b>{customer.data?.profile.username ?? "cliente"}</b> · somente leitura
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to={store ? "/dashboard" : "/"}>
                <Store className="size-4" />
                {store ? "Voltar ao painel do cliente" : "Ver loja como cliente"}
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <a href="/admin/clientes" target="_top">
                <ArrowLeft className="size-4" />
                Voltar aos clientes
              </a>
            </Button>
          </div>
        </div>
      </div>
      {store &&
      (!user ||
        customer.isPending ||
        customer.isError ||
        customer.data?.profile.account_status === "blocked") ? (
        <div role="alert" className="mx-auto max-w-7xl px-5 py-16">
          {!user && !loading
            ? "Entre como Admin na prévia para visualizar esta conta."
            : customer.isError
              ? "Não foi possível confirmar a conta do cliente."
              : customer.isPending
                ? "Carregando visualização…"
                : "Conta restrita. A vitrine não está disponível para esta conta."}
        </div>
      ) : store || viewModeSupports(pathname) ? (
        children
      ) : (
        <div role="alert" className="mx-auto max-w-7xl px-5 py-16">
          Esta página não está disponível no modo somente leitura.
        </div>
      )}
    </>
  );
}
