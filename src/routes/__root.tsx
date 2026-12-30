import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AuthProvider } from "@/lib/auth-context";
import { Toaster } from "@/components/ui/sonner";
import { CartProvider } from "@/lib/cart-context";
import { BmCartProvider } from "@/lib/bm-cart";
import { ThemeProvider, themeInitScript } from "@/lib/theme-context";
import { CartSheet } from "@/components/cart-sheet";
import { CartSync } from "@/components/cart-sync";
import { AnalyticsTracker } from "@/components/analytics-tracker";
import { AnalyticsConsent } from "@/components/analytics-consent";
import { MaintenanceNotice } from "@/components/maintenance-notice";
import { SectionGate } from "@/components/section-gate";
import { AccountAccessGate } from "@/components/account-access-gate";
import { StorefrontViewShell } from "@/components/storefront-view-shell";
import { useViewAsUserId, installViewModeGuard } from "@/lib/view-mode";
import { WhatsappFloat } from "@/components/whatsapp-float";

function NotFoundComponent() {
  const links: Array<{
    to: "/" | "/loja" | "/mais-vendidos" | "/dashboard/suporte";
    label: string;
  }> = [
    { to: "/loja", label: "Ver a loja" },
    { to: "/mais-vendidos", label: "Mais vendidos" },
    { to: "/dashboard/suporte", label: "Falar com o suporte" },
  ];
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5">
      <div className="max-w-md text-center">
        <p className="font-display text-7xl font-bold text-brand-light">404</p>
        <h1 className="mt-4 font-display text-2xl font-semibold text-foreground">
          Página não encontrada
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          O endereço que você acessou não existe ou foi movido. Confira uma das opções abaixo.
        </p>
        <div className="mt-7 flex flex-col items-center gap-3">
          <Link
            to="/"
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao início
          </Link>
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
            {links.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="font-medium text-brand-light hover:underline"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Franco Contingência" },
      { name: "description", content: "Marketplace de infraestrutura para operações digitais." },
      { name: "author", content: "Franco Contingência" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Archivo+Black&family=Manrope:wght@400;500;600;700;800&display=swap",
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const viewAs = useViewAsUserId();
  if (viewAs) installViewModeGuard();

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <AccountAccessGate>
            <CartProvider>
              <BmCartProvider>
                <MaintenanceNotice />
                <StorefrontViewShell>
                  <SectionGate>
                    <Outlet />
                  </SectionGate>
                </StorefrontViewShell>
                {!viewAs && (
                  <>
                    <AnalyticsTracker />
                    <AnalyticsConsent />
                    <CartSheet />
                    <CartSync />
                  </>
                )}
                <WhatsappFloat />
                <Toaster richColors />
              </BmCartProvider>
            </CartProvider>
          </AccountAccessGate>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
