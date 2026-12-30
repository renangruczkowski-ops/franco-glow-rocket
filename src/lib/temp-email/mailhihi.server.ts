import type { TempEmailServerProvider } from "./provider-registry.server";
import { TempEmailError, type TempMessageSummary } from "./types";

const BASE = "https://mailhihi.com";
// Random, public receive-only mailbox for the owner's requested internal test.
const TEST_ADDRESS = "franco10ab183b78ce49ef9a973625fc01fc09@mailuio.com";
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/;
type MailHiHiList = { result: TempMessageSummary[]; serverTime: string };

// Short random names like MailHiHi's own shuffle: 5-7 lowercase letters + 2-3 digits (e.g. "kauana21").
function randomShortUsername(): string {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const byte = (i: number) => bytes[i] ?? 0;
  const letterCount = 5 + (byte(0) % 3);
  let name = "";
  for (let i = 0; i < letterCount; i++) name += letters[byte(1 + i) % 26] ?? "a";
  return `${name}${100 + (byte(9) % 900)}`;
}

export function createMailHiHiProvider(
  transport: typeof fetch = fetch,
): TempEmailServerProvider & { domains(): Promise<string[]> } {
  async function request(path: string, fields?: Record<string, string>) {
    let response: Response;
    try {
      response = await transport(`${BASE}${path}`, {
        method: fields ? "POST" : "GET",
        ...(fields
          ? {
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              body: new URLSearchParams(fields),
            }
          : {}),
        signal: AbortSignal.timeout(15_000),
        redirect: "manual", // workerd rejects 'error'; a 3xx is !ok and fails below.
      });
    } catch {
      throw new TempEmailError(
        "provider_error",
        "MailHiHi: falha de conexão ou tempo de resposta excedido.",
      );
    }
    if (!response.ok)
      throw new TempEmailError("provider_error", `MailHiHi respondeu HTTP ${response.status}.`);
    const text = await response.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { text, json: null };
    }
    if (json && typeof json === "object" && "error" in json) {
      if (json.error === "Auth_Token")
        throw new TempEmailError(
          "forbidden",
          "MailHiHi: este domínio exige token (Auth_Token). Nenhuma autenticação foi contornada.",
        );
      throw new TempEmailError("provider_error", "MailHiHi retornou um erro na consulta.");
    }
    return { text, json };
  }
  async function domains(): Promise<string[]> {
    const { json } = await request("/api/domain_list");
    if (
      !json ||
      typeof json !== "object" ||
      !("status" in json) ||
      json.status !== "success" ||
      !("data" in json) ||
      !Array.isArray(json.data)
    ) {
      throw new TempEmailError("provider_error", "MailHiHi: resposta de domínios inválida.");
    }
    const names = json.data.flatMap((item: unknown) => {
      if (
        !item ||
        typeof item !== "object" ||
        !("domain_name" in item) ||
        typeof item.domain_name !== "string"
      )
        return [];
      const name = item.domain_name.trim().toLowerCase();
      return domainPattern.test(name) ? [name] : [];
    });
    const unique = [...new Set(names)];
    if (!unique.length)
      throw new TempEmailError("provider_error", "MailHiHi não retornou domínios disponíveis.");
    return unique;
  }
  async function fields(address: string) {
    const [username, domain, extra] = address.toLowerCase().split("@");
    if (
      !username ||
      !/^[a-z0-9._-]{1,64}$/.test(username) ||
      !domain ||
      extra ||
      !(await domains()).includes(domain)
    ) {
      throw new TempEmailError("not_found", "Endereço ou domínio MailHiHi inválido.");
    }
    return { username, domain };
  }
  async function list(fields: Record<string, string>): Promise<MailHiHiList> {
    const { json } = await request("/messages", fields);
    if (
      !json ||
      typeof json !== "object" ||
      !("result" in json) ||
      !Array.isArray(json.result) ||
      !("server_time" in json) ||
      typeof json.server_time !== "string"
    ) {
      throw new TempEmailError("provider_error", "MailHiHi: resposta da caixa inválida.");
    }
    const result = json.result.map((row: unknown): TempMessageSummary => {
      if (
        !row ||
        typeof row !== "object" ||
        !("id" in row) ||
        !["string", "number"].includes(typeof row.id) ||
        !("subject" in row) ||
        typeof row.subject !== "string" ||
        !("from" in row) ||
        typeof row.from !== "string" ||
        !("date" in row) ||
        typeof row.date !== "string"
      ) {
        throw new TempEmailError("provider_error", "MailHiHi: mensagem com formato inválido.");
      }
      return {
        id: String(row.id),
        subject: row.subject,
        from: row.from,
        receivedAt: row.date.replace(" ", "T"),
        read: false,
      };
    });
    return { result, serverTime: json.server_time };
  }
  return {
    id: "mailhihi",
    domains,
    currentInbox: async () => {
      await list(await fields(TEST_ADDRESS));
      return { address: TEST_ADDRESS, expiresAt: null };
    },
    async createInbox(options) {
      const username = options?.username ?? randomShortUsername();
      if (!/^[a-z0-9._-]{1,64}$/.test(username))
        throw new TempEmailError(
          "not_found",
          "Use de 1 a 64 letras, números, pontos, traços ou sublinhados no nome.",
        );
      const available = await domains();
      if (options?.domain && !available.includes(options.domain))
        throw new TempEmailError("not_found", "Domínio MailHiHi indisponível.");
      for (const domain of options?.domain ? [options.domain] : available) {
        try {
          await list({ username, domain });
          return { address: `${username}@${domain}`, expiresAt: null };
        } catch (error) {
          // Skip token-only domains; never supply guessed credentials or retry authentication.
          if (!options?.domain && error instanceof TempEmailError && error.code === "forbidden")
            continue;
          throw error;
        }
      }
      throw new TempEmailError("forbidden", "MailHiHi: os domínios disponíveis exigem token.");
    },
    async listMessages(address) {
      return (await list(await fields(address))).result;
    },
    async getMessage(address, id) {
      const mailbox = await fields(address);
      const summary = (await list(mailbox)).result.find((message) => message.id === id);
      if (!summary)
        throw new TempEmailError("not_found", "Mensagem MailHiHi não encontrada nesta caixa.");
      const { text, json } = await request("/messages", { ...mailbox, id });
      const html = typeof json === "string" ? json : json === null ? text : null;
      if (html === null)
        throw new TempEmailError(
          "provider_error",
          "MailHiHi: conteúdo da mensagem não veio em HTML.",
        );
      return { ...summary, read: true, body: html, html };
    },
    // MailHiHi documents no deletion API; closing only clears the local view.
    async closeInbox() {},
  };
}
