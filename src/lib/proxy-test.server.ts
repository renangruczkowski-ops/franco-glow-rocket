// Teste real de proxy: abre conexão no host:porta da proxy entregue, pede uma página que
// devolve o IP de saída e mede o tempo até a resposta. Dados de acesso nunca saem do servidor
// nem vão para logs. Só testa destinos públicos (bloqueia endereços internos — evita SSRF).
import net from "node:net";
import dns from "node:dns/promises";

export type ProxyTestCode =
  | "ok"
  | "timeout"
  | "auth"
  | "refused"
  | "dns"
  | "unreachable"
  | "bad_response"
  | "incomplete"
  | "blocked_target"
  | "service";
export type ProxyTestResult = {
  ok: boolean;
  code: ProxyTestCode;
  protocol: "http" | "socks5";
  exitIp: string | null;
  latencyMs: number | null;
  error: string | null;
};

type Cred = {
  host?: string | null;
  ip?: string | null;
  port_http?: number | null;
  port_socks5?: number | null;
  port?: number | null;
  username?: string | null;
  password?: string | null;
};

const TARGET_HOST = "api64.ipify.org";
const MESSAGES: Record<ProxyTestCode, string | null> = {
  ok: null,
  timeout: "A proxy não respondeu dentro do tempo limite.",
  auth: "Usuário ou senha recusados pela proxy.",
  refused: "A proxy recusou a conexão nesta porta.",
  dns: "O endereço da proxy não foi encontrado.",
  unreachable: "Não foi possível alcançar o servidor da proxy.",
  bad_response: "A proxy respondeu, mas não completou a requisição de teste.",
  incomplete: "Dados de conexão incompletos para este protocolo.",
  blocked_target: "Endereço da proxy não permitido para teste.",
  service: "O serviço de teste falhou. Tente novamente.",
};

const fail = (code: ProxyTestCode, protocol: "http" | "socks5"): ProxyTestResult => ({
  ok: false,
  code,
  protocol,
  exitIp: null,
  latencyMs: null,
  error: MESSAGES[code],
});

/** Endereços privados, loopback, link-local, CGNAT e afins não podem ser alvo do teste. */
export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v === "::" || v === "::1") return true;
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v);
}

async function resolvePublic(host: string): Promise<string | ProxyTestCode> {
  if (net.isIP(host)) return isPrivateAddress(host) ? "blocked_target" : host;
  try {
    const list = await dns.lookup(host, { all: true });
    if (!list.length) return "dns";
    if (list.some((r) => isPrivateAddress(r.address))) return "blocked_target";
    return list[0]?.address ?? "dns";
  } catch {
    return "dns";
  }
}

function socketCode(e: NodeJS.ErrnoException): ProxyTestCode {
  if (e.code === "ECONNREFUSED") return "refused";
  if (e.code === "ENOTFOUND" || e.code === "EAI_AGAIN") return "dns";
  if (e.code === "ETIMEDOUT") return "timeout";
  return "unreachable";
}

export async function testProxy(
  c: Cred,
  protocol: "http" | "socks5",
  timeoutMs = 12000,
): Promise<ProxyTestResult> {
  const host = (c.host || c.ip || "").trim();
  const port = Number(protocol === "socks5" ? c.port_socks5 : (c.port_http ?? c.port));
  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535)
    return fail("incomplete", protocol);
  const addr = await resolvePublic(host);
  if (addr === "blocked_target" || addr === "dns") return fail(addr, protocol);
  const started = Date.now();

  return new Promise((resolve) => {
    let buf = Buffer.alloc(0);
    let stage: "greet" | "auth" | "connect" | "http" = protocol === "socks5" ? "greet" : "http";
    let done = false;
    const finish = (r: ProxyTestResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(r);
    };
    const httpReq = (absolute: boolean) =>
      `GET ${absolute ? `http://${TARGET_HOST}` : ""}/?format=json HTTP/1.1\r\nHost: ${TARGET_HOST}\r\n${absolute && c.username ? `Proxy-Authorization: Basic ${Buffer.from(`${c.username}:${c.password ?? ""}`).toString("base64")}\r\n` : ""}User-Agent: franco-proxy-check\r\nConnection: close\r\n\r\n`;
    const socket = net.connect({ host: addr, port }, () => {
      if (protocol === "http") socket.write(httpReq(true));
      else socket.write(Buffer.from(c.username ? [5, 2, 0, 2] : [5, 1, 0]));
    });
    const timer = setTimeout(() => finish(fail("timeout", protocol)), timeoutMs);
    const readHttp = () => {
      const text = buf.toString("utf8");
      const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(text)?.[1] ?? 0);
      if (status === 407) return finish(fail("auth", protocol));
      if (status && status !== 200) return finish(fail("bad_response", protocol));
      const ip = /"ip"\s*:\s*"([^"]+)"/.exec(text)?.[1];
      if (ip)
        finish({
          ok: true,
          code: "ok",
          protocol,
          exitIp: ip,
          latencyMs: Date.now() - started,
          error: null,
        });
    };
    socket.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      if (stage === "http") return readHttp();
      if (stage === "greet" && buf.length >= 2) {
        const method = buf[1];
        buf = buf.subarray(2);
        if (method === 0xff)
          return finish({
            ...fail("auth", protocol),
            error: "A proxy não aceitou o método de autenticação SOCKS5 oferecido.",
          });
        if (method === 2) {
          const u = Buffer.from(c.username ?? ""),
            p = Buffer.from(c.password ?? "");
          stage = "auth";
          socket.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([p.length]), p]));
          return;
        }
        stage = "connect";
      } else if (stage === "auth" && buf.length >= 2) {
        if (buf[1] !== 0) return finish(fail("auth", protocol));
        buf = buf.subarray(2);
        stage = "connect";
      } else if (stage === "connect" && buf.length >= 2) {
        if (buf[1] !== 0) return finish(fail("bad_response", protocol));
        buf = Buffer.alloc(0);
        stage = "http";
        socket.write(httpReq(false));
        return;
      } else return;
      if (stage === "connect") {
        const h = Buffer.from(TARGET_HOST);
        socket.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, Buffer.from([0, 80])]));
        buf = Buffer.alloc(0); // próxima resposta = CONNECT
      }
    });
    socket.on("error", (e) => finish(fail(socketCode(e as NodeJS.ErrnoException), protocol)));
    socket.on("close", () => finish(fail("bad_response", protocol)));
  });
}

/** Compatibilidade com chamadas antigas (somente HTTP). */
export const testHttpProxy = (c: Cred, timeoutMs?: number) => testProxy(c, "http", timeoutMs);
