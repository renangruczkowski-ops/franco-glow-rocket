/**
 * Auth admin.signOut requires a logged-in JWT, not a user UUID. The managed
 * Auth API has no UUID-only revocation endpoint. Never create a target session,
 * change its password/ban or mutate managed Auth tables to work around this.
 */
export function refuseUnsupportedCustomerRevocation(): never {
  throw new Error(
    "Encerramento remoto de sessões indisponível: o serviço de acesso não permite revogar sessões apenas pelo identificador da conta. Nenhuma sessão foi encerrada e o bloqueio existente foi mantido.",
  );
}
