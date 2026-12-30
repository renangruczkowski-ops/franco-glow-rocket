/**
 * Guarda das tentativas de entrada sem sucesso (chamada pública, sem sessão).
 *
 * Como qualquer pessoa pode chamar a função, duas defesas:
 * 1. só a própria loja registra (origem da requisição confere com o host);
 * 2. limite de curta duração por IP e por conta, com memória máxima fixa.
 */
export type Throttle = { allow(key: string, now?: number): boolean };

export function createThrottle(opts: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): Throttle {
  const { limit, windowMs, maxKeys = 500 } = opts;
  const hits = new Map<string, number[]>();
  return {
    allow(key: string, now: number = Date.now()): boolean {
      const since = now - windowMs;
      const recent = (hits.get(key) ?? []).filter((t) => t > since);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      while (hits.size > maxKeys) {
        const oldest = hits.keys().next();
        if (oldest.done) break;
        hits.delete(oldest.value);
      }
      return true;
    },
  };
}

/** A loja que recebe a chamada (host da requisição) precisa ser a loja que a originou. */
export function isSameSite(origin: string | null, hosts: string[]): boolean {
  if (!origin || hosts.length === 0) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  if (!originHost) return false;
  return hosts.some((h) => h.trim().toLowerCase() === originHost.toLowerCase());
}
