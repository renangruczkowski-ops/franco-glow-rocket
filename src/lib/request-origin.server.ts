import { getRequest } from "@tanstack/react-start/server";

/**
 * Origem da requisição atual e os hosts pelos quais a loja é conhecida.
 * `x-forwarded-host` entra porque a borda da hospedagem pode receber por um host
 * interno e servir pelo domínio público; só o host interno quebraria o registro
 * de tentativas de entrada sem sucesso.
 */
export function serverRequestOriginInfo(): { origin: string | null; hosts: string[] } {
  try {
    const req = getRequest() as Request | undefined;
    const headers = req?.headers;
    if (!headers) return { origin: null, hosts: [] };
    const origin = headers.get("origin") ?? headers.get("referer");
    const hosts = [headers.get("host"), headers.get("x-forwarded-host")]
      .filter((v): v is string => Boolean(v))
      .flatMap((v) => v.split(","))
      .map((v) => v.trim())
      .filter(Boolean);
    return { origin: origin ?? null, hosts };
  } catch {
    return { origin: null, hosts: [] };
  }
}

/** Navegador informado na própria requisição (nunca no corpo enviado por quem chama). */
export function serverRequestUserAgent(): string | null {
  try {
    const ua = getRequest()?.headers.get("user-agent")?.trim();
    return ua ? ua.slice(0, 200) : null;
  } catch {
    return null;
  }
}
