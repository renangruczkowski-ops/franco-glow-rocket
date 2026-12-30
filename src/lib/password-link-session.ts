import type { Session } from "@supabase/supabase-js";

// Auth represents an accepted email link with AMR "otp", not necessarily
// "invite"/"recovery". Callers must also validate the session with getUser().
export function hasPasswordLinkSession(session: Pick<Session, "access_token"> | null): boolean {
  try {
    const part = session?.access_token.split(".")[1];
    if (!part) return false;
    const claims: unknown = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    if (!claims || typeof claims !== "object" || !("amr" in claims) || !Array.isArray(claims.amr))
      return false;
    return claims.amr.some(
      (entry: unknown) =>
        !!entry &&
        typeof entry === "object" &&
        "method" in entry &&
        ["otp", "invite", "recovery"].includes(String(entry.method)),
    );
  } catch {
    return false;
  }
}
