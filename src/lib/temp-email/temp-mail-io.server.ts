import {
  TempEmailError,
  type TempInbox,
  type TempMessageFull,
  type TempMessageSummary,
} from "./types";
import type { TempEmailServerProvider } from "./provider-registry.server";

/**
 * Conector do Temp Mail (temp-mail.io), baseado SOMENTE na documentação oficial pública:
 * https://docs.temp-mail.io/docs/getting-started e páginas de endpoints (create-email-v-1,
 * get-email-messages-v-1, get-message-v-1, delete-email-v-1).
 *
 * - Base URL: https://api.temp-mail.io — autenticação: header X-API-Key (conta premium).
 * - Erros: JSON { error: { type, code, detail } } com códigos not_found, invalid_api_key,
 *   rate_limited, validation_error; limite informado nos headers X-Ratelimit-*.
 * - A chave é lida de process.env DENTRO de cada método (Secret do servidor), nunca no navegador.
 * - Nenhuma chamada real é feita sem a chave configurada; testes usam fetch simulado.
 */

const BASE_URL = "https://api.temp-mail.io";

/** fetch injetável para testes simulados (padrão: fetch global). */
export type TempMailFetch = (input: string, init?: RequestInit) => Promise<Response>;

type ApiMessage = {
  id: string;
  from: string;
  to?: string;
  cc?: string[];
  subject: string;
  body_text?: string;
  body_html?: string;
  created_at: string;
  attachments?: { id: string; name: string; size: number }[];
};

function toSummary(m: ApiMessage): TempMessageSummary {
  return { id: m.id, from: m.from, subject: m.subject, receivedAt: m.created_at, read: false };
}

/** Converte respostas de erro documentadas em TempEmailError. */
async function toError(res: Response): Promise<TempEmailError> {
  let code = "";
  let detail = "";
  try {
    const body = (await res.json()) as { error?: { code?: string; detail?: string } };
    code = body.error?.code ?? "";
    detail = body.error?.detail ?? "";
  } catch {
    /* corpo não-JSON: mantém código vazio */
  }

  if (res.status === 429 || code === "rate_limited") {
    const reset = Number(res.headers.get("X-Ratelimit-Reset"));
    const retryAfterSec =
      Number.isFinite(reset) && reset > 0 ? Math.max(1, Math.ceil(reset - Date.now() / 1000)) : 60;
    return new TempEmailError("rate_limited", detail || "rate_limited", retryAfterSec);
  }
  if (code === "invalid_api_key" || res.status === 401 || res.status === 403) {
    return new TempEmailError("provider_error", detail || "invalid_api_key");
  }
  if (code === "not_found" || res.status === 404) {
    // Caixa expirada/excluída ou mensagem inexistente — a API usa o mesmo código not_found.
    return new TempEmailError("not_found", detail || "not_found");
  }
  return new TempEmailError("provider_error", detail || `http_${res.status}`);
}

export function createTempMailIoProvider(
  fetchImpl: TempMailFetch = fetch,
): TempEmailServerProvider {
  /** Lê a chave do Secret do servidor; sem ela, nenhuma chamada sai. */
  const apiKey = () => {
    const key = (process.env["TEMP_MAIL_IO_API_KEY"] ?? "").trim();
    if (!key) throw new TempEmailError("provider_error", "TEMP_MAIL_IO_API_KEY não configurada");
    return key;
  };

  const request = async (path: string, init?: RequestInit): Promise<Response> => {
    const res = await fetchImpl(`${BASE_URL}${path}`, {
      ...init,
      headers: { "X-API-Key": apiKey(), Accept: "application/json", ...(init?.headers ?? {}) },
    });
    if (!res.ok) throw await toError(res);
    return res;
  };

  return {
    id: "temp-mail-io",

    // POST /v1/emails → { email, ttl } (ttl em segundos)
    async createInbox(): Promise<TempInbox> {
      const res = await request("/v1/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = (await res.json()) as { email: string; ttl: number };
      const expiresAt =
        Number.isFinite(data.ttl) && data.ttl > 0
          ? new Date(Date.now() + data.ttl * 1000).toISOString()
          : null;
      return { address: data.email, expiresAt };
    },

    // GET /v1/emails/:email/messages → { messages: [...] }
    async listMessages(address: string): Promise<TempMessageSummary[]> {
      const res = await request(`/v1/emails/${encodeURIComponent(address)}/messages`);
      const data = (await res.json()) as { messages: ApiMessage[] };
      return (data.messages ?? []).map(toSummary);
    },

    // GET /v1/messages/:id → mensagem completa (body_text / body_html)
    async getMessage(address: string, messageId: string): Promise<TempMessageFull> {
      const res = await request(`/v1/messages/${encodeURIComponent(messageId)}`);
      const m = (await res.json()) as ApiMessage;
      if (m.to && m.to.toLowerCase() !== address.toLowerCase()) {
        // Proteção: nunca devolver mensagem de outra caixa.
        throw new TempEmailError("not_found", "message_belongs_to_other_inbox");
      }
      return { ...toSummary(m), body: m.body_text || m.body_html || "" };
    },

    // DELETE /v1/emails/:email → encerra a caixa e apaga as mensagens
    async closeInbox(address: string): Promise<void> {
      await request(`/v1/emails/${encodeURIComponent(address)}`, { method: "DELETE" });
    },
  };
}
