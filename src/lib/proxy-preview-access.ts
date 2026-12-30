/** Prévia oculta: apenas contas QA ativas. Isto não concede acesso ao Admin sem marcação QA. */
export function mayPreviewProxy(
  profile: { is_qa_account: boolean | null; account_status: string | null } | null | undefined,
): boolean {
  return profile?.is_qa_account === true && profile.account_status === "active";
}

export type ProxyPreviewMode = "qa" | "admin" | null;

/** Permissão que dá direito à prévia administrativa (mesma do Admin > Proxy). */
export const PROXY_ADMIN_PERMISSION = "catalog:read";

/**
 * Decide o acesso à prévia com dados lidos NO SERVIDOR.
 * - QA ativo → "qa" (pode registrar pedidos de teste).
 * - Super Admin ativo, ou papel com permissão de Proxy → "admin" (só visualiza; nunca registra).
 * - Demais (visitante, cliente comum, suporte sem permissão, conta inativa) → null.
 */
export function decideProxyPreview(input: {
  profile: { is_qa_account: boolean | null; account_status: string | null } | null | undefined;
  roles: string[];
  permissions: string[];
}): ProxyPreviewMode {
  if (!input.profile || input.profile.account_status !== "active") return null;
  if (mayPreviewProxy(input.profile)) return "qa";
  if (input.roles.includes("super_admin")) return "admin";
  if (input.roles.length > 0 && input.permissions.includes(PROXY_ADMIN_PERMISSION)) return "admin";
  return null;
}
