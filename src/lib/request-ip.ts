import { createServerOnlyFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

/** Validação de IPv4/IPv6 (sem dependências de servidor; usada também em testes). */
export function isValidIp(v: string): boolean {
  if (/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(v)) return true;
  if (!/^[0-9a-f:.]+$/i.test(v) || !v.includes(":") || v.length > 45) return false;
  try {
    new URL(`http://[${v}]/`);
    return true;
  } catch {
    return false;
  }
}

/** Só aceita o cabeçalho quando a borda da hospedagem garante a origem; senão "IP indisponível". */
export function trustedIp(header: string | null, viaTrustedEdge: boolean): string | null {
  if (!viaTrustedEdge) return null;
  const v = header?.trim();
  return v && isValidIp(v) ? v : null;
}

/**
 * IP confiável da requisição atual — só existe no servidor (o corpo é removido do pacote do navegador).
 * `cf-connecting-ip` só vale quando a requisição passou pela borda da hospedagem (runtime anexa `request.cf`).
 */
export const requestIp = createServerOnlyFn(async (): Promise<string | null> => {
  try {
    const req = getRequest() as (Request & { cf?: unknown }) | undefined;
    const viaEdge = !!req && typeof req.cf === "object" && req.cf !== null;
    return trustedIp(req?.headers.get("cf-connecting-ip") ?? null, viaEdge);
  } catch {
    return null;
  }
});
