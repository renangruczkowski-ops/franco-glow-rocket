export const SIGNUP_DOMAINS = ["gmail.com", "outlook.com", "icloud.com"] as const;
export function allowedSignupEmail(value: string): boolean {
  const match = /^[^\s@]+@([a-z0-9.-]+)$/i.exec(value.trim());
  return !!match && SIGNUP_DOMAINS.some((domain) => domain === match[1]?.toLowerCase());
}
export function normalizeSignupPhone(value: string): string | null {
  const input = value.trim();
  if (!/^[+\d\s().-]+$/.test(input)) return null;
  const digits = input.replace(/\D/g, "");
  if (input.startsWith("+")) return /^[1-9]\d{7,14}$/.test(digits) ? "+" + digits : null;
  return /^[1-9]\d{10}$/.test(digits) ? "+55" + digits : null;
}
export function verifiedPhone(
  user: { phone?: string | null; phone_confirmed_at?: string | null } | null | undefined,
): boolean {
  return (
    !!user?.phone &&
    /^[1-9]\d{7,14}$/.test(user.phone.replace(/^\+/, "")) &&
    !!user.phone_confirmed_at &&
    Number.isFinite(Date.parse(user.phone_confirmed_at))
  );
}
