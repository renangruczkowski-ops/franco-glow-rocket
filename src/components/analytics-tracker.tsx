import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  analyticsAllowed,
  captureUtms,
  sanitizePath,
  trackEvent,
  trackPageView,
} from "@/lib/analytics";

/** Registra page_view a cada navegação resolvida e captura UTMs na primeira página da sessão. */
export function AnalyticsTracker() {
  const router = useRouter();
  useEffect(() => {
    if (analyticsAllowed()) captureUtms();
    // Rotas administrativas não entram nas métricas públicas (privacidade da operação).
    const trackable = (path: string) => !path.startsWith("/admin");
    if (trackable(window.location.pathname)) trackPageView(window.location.pathname);
    const unsubscribe = router.subscribe("onResolved", ({ toLocation }) => {
      if (trackable(toLocation.pathname)) trackPageView(toLocation.pathname);
    });
    // Cliques: só elementos marcados com data-track (identificador estável), nunca cliques genéricos.
    const onClick = (e: MouseEvent) => {
      if (!trackable(window.location.pathname)) return;
      const target = e.target as HTMLElement | null;
      const el = target?.closest<HTMLElement>("[data-track]");
      if (!el) {
        // Links internos: identificador estável = região + destino (só caminho; da loja guarda apenas a categoria).
        const a = target?.closest<HTMLAnchorElement>("a[href]");
        if (!a) return;
        let url: URL;
        try {
          url = new URL(a.href, window.location.origin);
        } catch {
          return;
        }
        if (url.origin !== window.location.origin) return;
        const region =
          a.closest("[data-track-region]")?.getAttribute("data-track-region") ??
          (a.closest("header")
            ? "header"
            : a.closest("footer")
              ? "footer"
              : a.closest("nav,aside")
                ? "nav"
                : "page");
        const cat = url.pathname === "/loja" ? url.searchParams.get("categoria") : null;
        const prod = url.pathname.match(/^\/produto\/(\d+)/);
        const dest = sanitizePath(url.pathname);
        trackEvent(prod ? "product_click" : cat ? "category_click" : "nav_click", {
          element: `${region}:${dest}${cat ? `:${cat.slice(0, 40)}` : ""}`
            .slice(0, 80)
            .replace(/[^a-z0-9_:./-]/gi, "_"),
          entityType: prod ? "product" : undefined,
          entityId: prod ? prod[1] : undefined,
        });
        return;
      }
      trackEvent(el.dataset["trackEvent"] || "click", {
        element: el.dataset["track"],
        entityType: el.dataset["trackType"],
        entityId: el.dataset["trackId"],
      });
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => {
      unsubscribe();
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, [router]);
  return null;
}
