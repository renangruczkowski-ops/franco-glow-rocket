import { createDemoProvider } from "./provider";
import type { TempEmailResult, TempInbox, TempMessageFull, TempMessageSummary } from "./types";

/** Camada usada pela tela: a mesma interface serve à demonstração e ao fornecedor real (via servidor). */
export interface TempEmailClient {
  readonly mode: "demo" | "real";
  createInbox(options?: {
    username?: string;
    domain?: string;
  }): Promise<TempEmailResult<TempInbox>>;
  listMessages(address: string): Promise<TempEmailResult<TempMessageSummary[]>>;
  getMessage(address: string, id: string): Promise<TempEmailResult<TempMessageFull>>;
  closeInbox(address: string): Promise<TempEmailResult<null>>;
  /** Somente na demonstração. */
  addDemoMessage?(address: string): void;
}

const ok = <T>(value: T): TempEmailResult<T> => ({ ok: true, value });

export function createDemoClient(): TempEmailClient {
  const p = createDemoProvider();
  return {
    mode: "demo",
    createInbox: async () => ok({ address: p.generateAddress(), expiresAt: null }),
    listMessages: async (a) => ok(p.listMessages(a).map(({ body: _b, ...s }) => s)),
    async getMessage(a, id) {
      const m = p.listMessages(a).find((x) => x.id === id);
      if (!m) return { ok: false, code: "not_found", message: "Mensagem não encontrada." };
      p.markRead(a, id);
      return ok({ ...m, read: true });
    },
    closeInbox: async () => ok(null),
    addDemoMessage: (a) => {
      p.addDemoMessage?.(a);
    },
  };
}

type Fn<I, O> = (opts: I) => Promise<O>;
export function createServerClient(fns: {
  create: Fn<{ data: { username?: string; domain?: string } }, TempEmailResult<TempInbox>>;
  list: Fn<{ data: { address: string } }, TempEmailResult<TempMessageSummary[]>>;
  get: Fn<{ data: { address: string; id: string } }, TempEmailResult<TempMessageFull>>;
  close: Fn<{ data: { address: string } }, TempEmailResult<null>>;
}): TempEmailClient {
  const safe = async <T>(f: () => Promise<TempEmailResult<T>>): Promise<TempEmailResult<T>> => {
    try {
      return await f();
    } catch {
      return { ok: false, code: "provider_error", message: "Falha de conexão com o servidor." };
    }
  };
  return {
    mode: "real",
    createInbox: (options) => safe(() => fns.create({ data: options ?? {} })),
    listMessages: (address) => safe(() => fns.list({ data: { address } })),
    getMessage: (address, id) => safe(() => fns.get({ data: { address, id } })),
    closeInbox: (address) => safe(() => fns.close({ data: { address } })),
  };
}
