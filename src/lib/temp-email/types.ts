/** Tipos compartilhados (navegador e servidor) do e-mail temporário — somente recebimento. */
export type TempMessageSummary = {
  id: string;
  from: string;
  subject: string;
  receivedAt: string;
  read: boolean;
};
export type TempMessageFull = TempMessageSummary & { body: string; html?: string };
export type TempInbox = { address: string; expiresAt: string | null };

export type TempEmailErrorCode =
  "not_configured" | "rate_limited" | "provider_error" | "not_found" | "forbidden";

export type TempEmailResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: TempEmailErrorCode; message: string; retryAfterSec?: number | undefined };

export class TempEmailError extends Error {
  constructor(
    public code: TempEmailErrorCode,
    message: string,
    public retryAfterSec?: number | undefined,
  ) {
    super(message);
  }
}

export const TEMP_EMAIL_MESSAGES: Record<TempEmailErrorCode, string> = {
  not_configured:
    "Recebimento real indisponível: nenhum fornecedor de e-mail temporário está configurado.",
  rate_limited: "Limite de consultas atingido. Aguarde um pouco antes de atualizar.",
  provider_error: "O serviço de e-mail temporário não respondeu. Tente novamente em instantes.",
  not_found: "Mensagem ou endereço não encontrado.",
  forbidden: "Você não tem permissão para usar esta área.",
};
