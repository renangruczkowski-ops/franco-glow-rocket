import { z } from "zod";
import { TempEmailError, type TempInbox, type TempMessageSummary } from "./types";
import type { TempEmailServerProvider } from "./provider-registry.server";

// https://docs.mail.tm/api/{domains,accounts,messages}
// https://docs.mail.tm/getting-started/authentication
const BASE = "https://api.mail.tm";
const identity = z.object({ id: z.string(), address: z.string().email() });
const domain = z.object({ domain: z.string(), isActive: z.boolean(), isPrivate: z.boolean() });
const summary = z.object({
  id: z.string(),
  from: z.object({ address: z.string() }),
  subject: z.string(),
  createdAt: z.string(),
  seen: z.boolean(),
});
const full = summary.extend({ text: z.string().optional(), html: z.array(z.string()).optional() });

/** Must be implemented by coordinated server storage, never browser storage or worker globals. */
export type MailTmCredentials = { id: string; address: string; password: string; token: string };
export interface MailTmSessionStore {
  read(ownerId: string): Promise<MailTmCredentials | null>;
  write(ownerId: string, credentials: MailTmCredentials): Promise<void>;
  clear(ownerId: string): Promise<void>;
}
export interface MailTmDependencies {
  ownerId: string;
  sessions: MailTmSessionStore;
  /** Atomic aggregate permit across ALL instances sharing the provider's outbound IP. */
  acquirePermit(): Promise<void>;
  onRateLimit?(seconds: number): Promise<void>;
  fetchImpl: typeof fetch;
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

const toSummary = (m: z.infer<typeof summary>): TempMessageSummary => ({
  id: m.id,
  from: m.from.address,
  subject: m.subject,
  receivedAt: m.createdAt,
  read: m.seen,
});

/** Transport injected explicitly: no production factory is registered until secure storage exists. */
export function createMailTmProvider(deps: MailTmDependencies): TempEmailServerProvider & {
  listDomains(): Promise<string[]>;
  currentInbox(): Promise<TempInbox | null>;
} {
  const request = async (
    path: string,
    method = "GET",
    credentials?: MailTmCredentials,
    body?: unknown,
  ): Promise<Response> => {
    await deps.acquirePermit();
    let res: Response;
    try {
      res = await deps.fetchImpl(`${BASE}${path}`, {
        method,
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: "application/ld+json",
          ...(credentials ? { Authorization: `Bearer ${credentials.token}` } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new TempEmailError("provider_error", "provider_unavailable");
    }
    if (res.status === 429) {
      const seconds = Number(res.headers.get("Retry-After"));
      const delay = Number.isFinite(seconds) && seconds > 0 ? seconds : 60;
      await deps.onRateLimit?.(delay);
      throw new TempEmailError("rate_limited", "rate_limited", delay);
    }
    if (res.status === 401 || res.status === 403)
      throw new TempEmailError("provider_error", "authentication_failed");
    if (res.status === 404 || res.status === 410)
      throw new TempEmailError("not_found", "resource_unavailable");
    if (!res.ok) throw new TempEmailError("provider_error", "provider_failed");
    return res;
  };
  const session = async (address: string) => {
    const value = await deps.sessions.read(deps.ownerId);
    if (!value || value.address !== address)
      throw new TempEmailError("not_found", "inbox_unavailable");
    return value;
  };
  const listDomains = async () => {
    const results: string[] = [];
    for (let page = 1; page <= 10; page++) {
      const res = await request(`/domains?page=${page}`);
      const data = z
        .object({
          "hydra:member": z.array(domain),
          "hydra:view": z.object({ "hydra:next": z.string().optional() }).optional(),
        })
        .parse(await res.json());
      results.push(
        ...data["hydra:member"].filter((d) => d.isActive && !d.isPrivate).map((d) => d.domain),
      );
      if (!data["hydra:view"]?.["hydra:next"]) break;
    }
    return results;
  };
  return {
    id: "mail-tm",
    listDomains,
    async currentInbox() {
      const stored = await deps.sessions.read(deps.ownerId);
      return stored ? { address: stored.address, expiresAt: null } : null;
    },
    async createInbox() {
      const old = await deps.sessions.read(deps.ownerId);
      // Recover the SAME previously staged account via documented token + /me endpoints.
      // Never retry account POST when its previous result is uncertain.
      if (old && (!old.id || !old.token)) {
        const auth = z.object({ id: z.string(), token: z.string().min(1) }).parse(
          await (
            await request("/token", "POST", undefined, {
              address: old.address,
              password: old.password,
            })
          ).json(),
        );
        const recovered = { ...old, id: auth.id, token: auth.token };
        const me = identity.parse(await (await request("/me", "GET", recovered)).json());
        if (me.id !== auth.id || me.address !== old.address)
          throw new TempEmailError("provider_error", "invalid_account");
        await deps.sessions.write(deps.ownerId, recovered);
        return { address: old.address, expiresAt: null };
      }
      if (old) {
        try {
          await request(`/accounts/${encodeURIComponent(old.id)}`, "DELETE", old);
        } catch (e) {
          if (!(e instanceof TempEmailError) || e.code !== "not_found") throw e;
        }
        await deps.sessions.clear(deps.ownerId);
      }
      const domains = await listDomains();
      const chosen = domains[0];
      if (!chosen) throw new TempEmailError("provider_error", "no_domains");
      const address = `${randomHex(12)}@${chosen}`;
      const password = randomHex(32);
      await deps.sessions.write(deps.ownerId, { id: "", address, password, token: "" });
      const account = identity.parse(
        await (await request("/accounts", "POST", undefined, { address, password })).json(),
      );
      await deps.sessions.write(deps.ownerId, { ...account, password, token: "" });
      const auth = z
        .object({ id: z.string(), token: z.string().min(1) })
        .parse(await (await request("/token", "POST", undefined, { address, password })).json());
      if (auth.id !== account.id || account.address !== address)
        throw new TempEmailError("provider_error", "invalid_account");
      await deps.sessions.write(deps.ownerId, { ...account, password, token: auth.token });
      return { address: account.address, expiresAt: null };
    },
    async listMessages(address) {
      const stored = await session(address);
      const messages: TempMessageSummary[] = [];
      // Bounded pagination; each page consumes its own shared permit.
      for (let page = 1; page <= 10; page++) {
        const data = z
          .object({
            "hydra:member": z.array(summary),
            "hydra:view": z.object({ "hydra:next": z.string().optional() }).optional(),
          })
          .parse(await (await request(`/messages?page=${page}`, "GET", stored)).json());
        messages.push(...data["hydra:member"].map(toSummary));
        if (!data["hydra:view"]?.["hydra:next"]) break;
      }
      return messages;
    },
    async getMessage(address, id) {
      const stored = await session(address);
      const m = full.parse(
        await (await request(`/messages/${encodeURIComponent(id)}`, "GET", stored)).json(),
      );
      // React renders body as escaped text in the existing <pre>; no HTML execution or remote images.
      return { ...toSummary(m), body: m.text || (m.html ?? []).join("\n") };
    },
    async closeInbox(address) {
      const stored = await session(address);
      try {
        await request(`/accounts/${encodeURIComponent(stored.id)}`, "DELETE", stored);
      } catch (e) {
        if (!(e instanceof TempEmailError) || e.code !== "not_found") throw e;
      }
      await deps.sessions.clear(deps.ownerId);
    },
  };
}
