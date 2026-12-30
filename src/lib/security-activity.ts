import { supabase } from "@/integrations/supabase/client";

/**
 * Registro de atividades de segurança da própria conta.
 * Nunca grava senha, token, cookie, código de verificação nem IP completo.
 */
export type SecurityEventType =
  "login" | "login_failed" | "logout" | "password_change" | "session" | "mfa";

export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes("@")) return "conta";
  const [user, domain] = email.split("@");
  const head = (user ?? "").slice(0, 2);
  return `${head}${"*".repeat(Math.max(2, (user?.length ?? 2) - 2))}@${domain}`;
}

/** Resumo curto do navegador, sem identificadores detalhados. */
function shortAgent(): string {
  if (typeof navigator === "undefined") return "desconhecido";
  const ua = navigator.userAgent;
  const browser = /Edg/.test(ua)
    ? "Edge"
    : /Chrome/.test(ua)
      ? "Chrome"
      : /Safari/.test(ua)
        ? "Safari"
        : /Firefox/.test(ua)
          ? "Firefox"
          : "Navegador";
  const platform = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac/.test(ua)
          ? "macOS"
          : "Outro";
  return `${browser} · ${platform}`;
}

export async function recordSecurityActivity(input: {
  userId: string;
  eventType: SecurityEventType;
  summary: string;
  status?: "success" | "failed" | "info";
}) {
  try {
    await supabase.from("security_activities").insert({
      user_id: input.userId,
      event_type: input.eventType,
      summary: input.summary,
      status: input.status ?? "success",
      user_agent: shortAgent(),
      metadata: {},
    });
  } catch {
    // Registro de segurança nunca deve interromper o fluxo do usuário.
  }
}
