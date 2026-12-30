/**
 * Regras puras de concessão/remoção de funções administrativas.
 * Ficam isoladas para poderem ser testadas sem tocar em usuários reais.
 */
export type RevokeCheck = {
  targetRole: string | null;
  targetUserId: string | null;
  actorUserId: string;
  superAdminCount: number;
};

export type RevokeDecision =
  { allowed: true } | { allowed: false; reason: "self_revoke" | "last_super_admin" };

export function checkRevoke(input: RevokeCheck): RevokeDecision {
  if (input.targetUserId && input.targetUserId === input.actorUserId)
    return { allowed: false, reason: "self_revoke" };
  if (input.targetRole === "super_admin" && input.superAdminCount <= 1)
    return { allowed: false, reason: "last_super_admin" };
  return { allowed: true };
}
