import type { TempInbox, TempMessageFull, TempMessageSummary } from "./types";
import { createMailHiHiProvider } from "./mailhihi.server";

/**
 * Contrato que um fornecedor real deve implementar no servidor.
 * Erros devem ser lançados como TempEmailError ("rate_limited" com retryAfterSec, "not_found", "provider_error").
 * Credenciais são lidas de process.env DENTRO dos métodos (Secrets do servidor), nunca no navegador.
 */
export interface TempEmailServerProvider {
  readonly id: string;
  currentInbox?(): Promise<TempInbox | null>;
  domains?(): Promise<string[]>;
  createInbox(options?: { username?: string; domain?: string }): Promise<TempInbox>;
  listMessages(address: string): Promise<TempMessageSummary[]>;
  getMessage(address: string, messageId: string): Promise<TempMessageFull>;
  closeInbox(address: string): Promise<void>;
}

/** MailHiHi is the only enabled provider (preview and live, released by the owner on 28/10); access stays Admin-only in temp-email.functions. */
export function resolveTempEmailProvider(): TempEmailServerProvider | null {
  return createMailHiHiProvider();
}
