import { useSyncExternalStore } from "react";
import { isViewStorePath, VIEW_HEADER } from "./storefront-view-policy";

/**
 * Modo visualização: o Admin abre o painel do cliente dentro de um quadro (iframe) cujo nome
 * carrega o ID do cliente. Fora desse quadro o modo nunca liga, então o painel normal não muda.
 */
export const VIEW_FRAME_PREFIX = "franco-view:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readViewAsUserId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    if (window.self === window.top) return null;
  } catch {
    return null;
  }
  const name = window.name ?? "";
  if (!name.startsWith(VIEW_FRAME_PREFIX)) return null;
  const id = name.slice(VIEW_FRAME_PREFIX.length);
  return UUID.test(id) ? id : null;
}

const noop = () => () => {};
export function useViewAsUserId(): string | null {
  return useSyncExternalStore(noop, readViewAsUserId, () => null);
}

/** Páginas que mostram os dados do próprio cliente no modo visualização. */
export const VIEW_MODE_PATHS = [
  "/dashboard",
  "/dashboard/pedidos",
  "/dashboard/carteira",
  "/dashboard/favoritos",
  "/dashboard/suporte",
  "/dashboard/beneficios",
  "/dashboard/perfil",
];
export function viewModeSupports(pathname: string) {
  const p = pathname.replace(/\/+$/, "") || "/";
  return VIEW_MODE_PATHS.includes(p);
}

/** Pedidos que o modo visualização deixa passar: só leituras e a renovação do login. */
export function viewModeAllowsRequest(url: string, method: string) {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return true;
  return /\/auth\/v1\/token/.test(url);
}

let installed = false;
/** Bloqueia, dentro do quadro, qualquer envio que grave dados (botões, formulários e pedidos). */
export function installViewModeGuard() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const persistUrl = (url: string | URL | null | undefined) => {
    const next = new URL(url?.toString() ?? window.location.href, window.location.href);
    const id = readViewAsUserId();
    if (id && next.origin === window.location.origin) next.searchParams.set("francoView", id);
    return next.href;
  };
  const replace = window.history.replaceState.bind(window.history);
  const push = window.history.pushState.bind(window.history);
  window.history.replaceState = (data, unused, url) => replace(data, unused, persistUrl(url));
  window.history.pushState = (data, unused, url) => push(data, unused, persistUrl(url));
  replace(window.history.state, "", persistUrl(window.location.href));
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    if (!viewModeAllowsRequest(url, method))
      return Promise.reject(new Error("Modo visualização: somente leitura."));
    const target = new URL(url, window.location.href);
    const id = readViewAsUserId();
    if (id && target.origin === window.location.origin) {
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      headers.set(VIEW_HEADER, id);
      headers.set(
        "x-franco-view-surface",
        isViewStorePath(window.location.pathname) ? "store" : "panel",
      );
      return original(input, { ...init, headers });
    }
    return original(input, init);
  };
  const block = (e: Event) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el) return;
    if (e.type === "submit" && !isViewStorePath(window.location.pathname)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const link = el.closest("a");
    if (link instanceof HTMLAnchorElement && !link.closest("[data-view-allow]")) {
      const destination = new URL(link.href, window.location.href);
      if (
        destination.origin !== window.location.origin ||
        !(isViewStorePath(destination.pathname) || VIEW_MODE_PATHS.includes(destination.pathname))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      link.removeAttribute("target");
      destination.searchParams.set("francoView", readViewAsUserId() ?? "");
      link.href = destination.href;
    }
    const control = el.closest(
      "button, [role='button'], input, textarea, select, [role='switch'], [role='checkbox'], [role='menuitem']",
    );
    if (
      control &&
      !control.closest("[data-view-allow]") &&
      !isViewStorePath(window.location.pathname)
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  document.addEventListener("click", block, true);
  document.addEventListener("submit", block, true);
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        !isViewStorePath(window.location.pathname) &&
        e.key === "Enter" &&
        e.target instanceof HTMLElement &&
        e.target.closest("input, textarea, form")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  document.documentElement.dataset["viewMode"] = "true";
}
