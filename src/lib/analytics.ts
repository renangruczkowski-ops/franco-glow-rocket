/**
 * Franco Analytics — coleta client-side leve e sem dados sensíveis.
 * Sessão anônima por aba (sessionStorage), UTMs capturados na primeira página da sessão.
 * Nunca envia e-mail, telefone, senha, CPF ou conteúdo de formulários.
 */

import { readViewAsUserId } from "./view-mode";
const SESSION_KEY = "franco-analytics-session";
const UTM_KEY = "franco-analytics-utm";
const MAX_PAGE = 200;

export type AnalyticsPayload = {
  page?: string | undefined;
  entityType?: string | undefined;
  entityId?: string | undefined;
  metadata?: Record<string, string | number | boolean>;
};

function sessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.sessionStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return "unknown";
  }
}

type Utms = { utm_source?: string; utm_medium?: string; utm_campaign?: string };

/** Captura UTMs da URL uma vez por sessão e as preserva nos eventos seguintes. */
export function captureUtms(): Utms {
  try {
    const stored = window.sessionStorage.getItem(UTM_KEY);
    if (stored) return JSON.parse(stored) as Utms;
    const params = new URLSearchParams(window.location.search);
    const utms: Utms = {};
    for (const key of ["utm_source", "utm_medium", "utm_campaign"] as const) {
      const value = params.get(key);
      if (value) utms[key] = value.slice(0, 120);
    }
    window.sessionStorage.setItem(UTM_KEY, JSON.stringify(utms));
    return utms;
  } catch {
    return {};
  }
}

const BLOCKED_META = /pass|senha|token|secret|cpf|cnpj|documento|email|telefone|phone|card|cvv/i;

function sanitizeMetadata(
  input?: Record<string, string | number | boolean>,
): Record<string, string | number | boolean> {
  if (!input) return {};
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input)) {
    if (BLOCKED_META.test(key)) continue;
    clean[key.slice(0, 60)] = typeof value === "string" ? value.slice(0, 200) : value;
  }
  return clean;
}

export const CONSENT_KEY = "franco-analytics-consent";
export type Consent = "granted" | "denied";

/** Sinais de privacidade do navegador (Do Not Track / Global Privacy Control). */
export function browserOptOut(): boolean {
  try {
    const n = navigator as Navigator & { globalPrivacyControl?: boolean };
    return n.doNotTrack === "1" || n.globalPrivacyControl === true;
  } catch {
    return false;
  }
}

export function getConsent(): Consent | null {
  try {
    const v = window.localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

export function setConsent(v: Consent): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, v);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("franco:consent-changed", { detail: v }));
}

/** Analytics é opcional: só coleta após "Aceitar analytics" e sem sinal de privacidade do navegador. */
export function analyticsAllowed(): boolean {
  return getConsent() === "granted" && !browserOptOut();
}

/** Categoria do aparelho pela largura da tela — sem fingerprinting. */
function deviceType(): "mobile" | "tablet" | "desktop" {
  const w = window.innerWidth;
  return w < 768 ? "mobile" : w < 1100 ? "tablet" : "desktop";
}

/** Só o caminho, sem query string nem hash (evita tokens, links de convite etc.). */
function cleanPath(path: string): string {
  return sanitizePath(path);
}

/** Remove query/fragmento e troca segmentos longos (tokens, UUIDs, convites) por ":id". */
export function sanitizePath(path: string): string {
  return (path.split(/[?#]/)[0] ?? "")
    .split("/")
    .map((seg) => (seg.length >= 20 || /[0-9a-f]{8}-[0-9a-f]{4}/i.test(seg) ? ":id" : seg))
    .join("/")
    .slice(0, MAX_PAGE);
}

let lastKey = "";
let lastAt = 0;

async function bearer(): Promise<string | undefined> {
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token;
  } catch {
    return undefined;
  }
}

/** Envia um evento para a ingestão do servidor. Nunca lança erro na UI. */
export function trackEvent(
  event: string,
  payload: AnalyticsPayload & { element?: string | undefined } = {},
): void {
  if (typeof window === "undefined" || readViewAsUserId() || !analyticsAllowed()) return;
  try {
    const page = cleanPath(payload.page ?? window.location.pathname);
    // Evita duplicar o mesmo evento por re-renderização (mesmo evento/página/elemento em < 1,5 s).
    const dedupe = `${event}|${page}|${payload.element ?? ""}|${payload.entityId ?? ""}`;
    const now = Date.now();
    if (dedupe === lastKey && now - lastAt < 1500) return;
    lastKey = dedupe;
    lastAt = now;
    const body = JSON.stringify({
      events: [
        {
          event: event.slice(0, 60),
          session_id: sessionId(),
          page,
          element: payload.element?.slice(0, 80),
          device: deviceType(),
          entity_type: payload.entityType?.slice(0, 60),
          entity_id: payload.entityId?.slice(0, 120),
          metadata: sanitizeMetadata(payload.metadata),
          utms: captureUtms(),
          referrer: document.referrer
            ? new URL(document.referrer).hostname.slice(0, 120)
            : undefined,
        },
      ],
    });
    void bearer()
      .then((token) =>
        fetch("/api/public/analytics", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body,
          keepalive: true,
        }),
      )
      .catch(() => undefined);
  } catch {
    /* coleta nunca pode quebrar a experiência */
  }
}

export function trackPageView(path: string): void {
  trackEvent("page_view", { page: path });
}
