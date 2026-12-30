import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link, useLocation } from "@tanstack/react-router";
import { EyeOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useAuth } from "@/lib/auth-context";
import { useAdminIdentity, useAdminIdentityStatus } from "@/lib/use-admin-identity";
import { sectionForPath, useSectionVisibility } from "@/lib/section-visibility";
import { getProxyQaAccess } from "@/lib/proxy.functions";
import { ProxyAccessDiagnostic } from "@/components/proxy-access-diagnostic";
import { useViewAsUserId } from "@/lib/view-mode";
import { mentorshipToolsPreview } from "@/lib/contact-tools";

/** Bloqueia rotas ocultas para visitantes/clientes; Admin continua vendo, com aviso. */
export function SectionGate({ children }: { children: ReactNode }) {
  const viewAs = useViewAsUserId();
  const { pathname } = useLocation();
  const key = sectionForPath(pathname);
  const { ready, isVisible } = useSectionVisibility();
  const { user, loading } = useAuth();
  const identity = useAdminIdentity();
  const identityStatus = useAdminIdentityStatus();
  const isProxy = key === "proxy" || key === "dashboard.proxy";
  const checkQa = useServerFn(getProxyQaAccess);
  const qa = useQuery({
    queryKey: ["proxy-preview-access", user?.id],
    queryFn: () => checkQa(),
    enabled: Boolean(isProxy && user && !loading),
    staleTime: 0,
    refetchOnMount: "always",
    retry: 1,
  });
  // A visibilidade escolhida no Admin é a fonte de verdade também para Proxy.
  // A autorização especial abaixo só permite a prévia quando a seção estiver oculta.
  if (
    !key ||
    isVisible(key) ||
    ((mentorshipToolsPreview || identity.isAdmin) && (key === "mentorias" || key === "ferramentas"))
  )
    return <>{children}</>;
  // Aguarda a consulta e a confirmação do papel sem expor o conteúdo (falha = indisponível).
  if (
    !ready ||
    loading ||
    (!isProxy && identityStatus.isPending) ||
    (isProxy && user && qa.isPending)
  )
    return <div role="status" aria-label="Carregando" className="min-h-screen bg-background" />;
  if (!isProxy && user && identityStatus.isError)
    return (
      <div className="grid min-h-screen place-items-center bg-background px-5 text-foreground">
        <div role="alert" className="max-w-md text-center">
          <h1 className="font-display text-2xl font-semibold">
            Não foi possível confirmar seu acesso
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Tente novamente sem sair da sua conta.
          </p>
          <Button
            className="mt-6"
            variant="outline"
            disabled={identityStatus.isFetching}
            onClick={() => void identityStatus.refetch()}
          >
            <RefreshCw className="size-4" />
            Tentar novamente
          </Button>
        </div>
      </div>
    );
  if (!viewAs && user && (!isProxy ? identity.isAdmin : qa.data?.mode != null)) {
    return (
      <>
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-warning/50 bg-background px-4 py-2 text-center text-xs sm:fixed sm:bottom-4 sm:left-1/2 sm:z-[60] sm:-translate-x-1/2 sm:rounded-full sm:border sm:text-sm sm:shadow-lg"
        >
          <EyeOff className="size-4 text-warning" />{" "}
          {isProxy
            ? qa.data?.mode === "admin"
              ? "Prévia administrativa, preços fictícios — Proxy continua oculta ao público."
              : "Área Proxy em demonstração QA — indisponível para clientes comuns."
            : "Seção oculta para clientes — visível só para a administração."}
          {identity.isAdmin && (
            <Link
              to="/admin/visibilidade"
              className="font-semibold text-brand-light hover:underline"
            >
              Gerenciar
            </Link>
          )}
        </div>
        {children}
      </>
    );
  }
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="flex min-h-[60vh] items-center justify-center px-5 py-20">
        <div className="max-w-md text-center">
          <EyeOff className="mx-auto size-10 text-muted-foreground" />
          <h1 className="mt-5 font-display text-3xl font-semibold">
            Seção indisponível no momento
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Esta área não está disponível agora. Confira as demais opções da Franco Contingência.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link to="/">Voltar ao início</Link>
            </Button>
            {!user && (
              <Button asChild variant="outline">
                <Link
                  to="/login"
                  onClick={() =>
                    window.sessionStorage.setItem("franco-login-destination", pathname)
                  }
                >
                  Entrar como administrador
                </Link>
              </Button>
            )}
          </div>
          {isProxy && user && identity.isAdmin && (
            <div className="mt-8">
              <ProxyAccessDiagnostic />
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
