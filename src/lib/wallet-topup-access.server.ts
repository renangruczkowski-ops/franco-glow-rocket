import type { SupabaseClient } from "@supabase/supabase-js";

export const TOPUP_LOCKED_MESSAGE =
  "Sua primeira recarga precisa ser liberada pelo atendimento. Fale com o suporte para liberar o saldo na sua conta.";

/** Quem já teve recarga confirmada (ou foi liberado pelo atendimento) recarrega livre; quem nunca teve precisa de liberação. */
export async function walletTopupAllowed(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await db.rpc(
    "wallet_topup_eligible_service" as never,
    { _user: userId } as never,
  );
  if (error) throw new Error("Não foi possível verificar a liberação da recarga. Tente novamente.");
  return data === true;
}

export async function assertWalletTopupAllowed(db: SupabaseClient, userId: string) {
  if (!(await walletTopupAllowed(db, userId))) throw new Error(TOPUP_LOCKED_MESSAGE);
}
