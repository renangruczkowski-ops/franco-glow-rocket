export const IDENTITY_HOLD_REASON = "Verificação de identidade pendente:";
export const BLOCKED_ACCOUNT_MESSAGE =
  "Sua conta está bloqueada. Para solicitar a liberação, entre em contato pelo canal de atendimento.";
export function assertAccountNotBlocked(status: string | null | undefined) {
  if (status === "blocked") throw new Error(BLOCKED_ACCOUNT_MESSAGE);
}
export function missingAccountData(profile: {
  display_name?: string | null;
  cpf?: string | null;
  phone?: string | null;
}) {
  const missing: string[] = [];
  if (!profile.display_name?.trim()) missing.push("Nome");
  if (!profile.cpf?.trim()) missing.push("CPF");
  if (!profile.phone?.trim()) missing.push("WhatsApp");
  return missing;
}
export function isIdentityHold(reason: string | null | undefined) {
  return reason?.startsWith(IDENTITY_HOLD_REASON) ?? false;
}
export function assertManualUnblockAllowed(reason: string | null | undefined) {
  if (isIdentityHold(reason))
    throw new Error(
      "Liberação indisponível: exige nome/CPF verificados e WhatsApp confirmado por código. A verificação ainda não está conectada.",
    );
}
