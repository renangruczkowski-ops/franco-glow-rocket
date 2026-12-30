// Ponte mTLS Franco -> Sicoob Pix (produção). Node 18+, sem dependências.
// Variáveis: SICOOB_CLIENT_ID, SICOOB_PFX_PATH, SICOOB_PFX_PASSWORD,
//            SICOOB_BRIDGE_SECRET, PORT (padrão 8443), SICOOB_SCOPES (opcional).
import https from "node:https";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";

const AUTH_HOST = "auth.sicoob.com.br";
const AUTH_PATH = "/auth/realms/cooperado/protocol/openid-connect/token";
const API_HOST = "api.sicoob.com.br";
const API_BASE = "/pix/api/v2";
const SCOPES =
  process.env.SICOOB_SCOPES ||
  "cob.read cob.write cobv.read cobv.write pix.read pix.write webhook.read webhook.write";

for (const k of [
  "SICOOB_CLIENT_ID",
  "SICOOB_PFX_PATH",
  "SICOOB_PFX_PASSWORD",
  "SICOOB_BRIDGE_SECRET",
]) {
  if (!process.env[k]) {
    console.error(`Falta a variável ${k}`);
    process.exit(1);
  }
}
const agent = new https.Agent({
  pfx: fs.readFileSync(process.env.SICOOB_PFX_PATH),
  passphrase: process.env.SICOOB_PFX_PASSWORD,
  keepAlive: true,
});
const SECRET = process.env.SICOOB_BRIDGE_SECRET;
const ALLOWED = /^\/(cob|cobv|pix|webhook)(\/[A-Za-z0-9._:@+-]+)*(\?[A-Za-z0-9=&._:%-]*)?$/;

function req(opts, body) {
  return new Promise((resolve, reject) => {
    const r = https.request({ agent, timeout: 20000, ...opts }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode, text: data }));
    });
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.on("error", reject);
    if (body) r.write(body);
    r.end();
  });
}

let token = null,
  tokenExp = 0;
async function getToken() {
  if (token && Date.now() < tokenExp - 30000) return token;
  const form = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: process.env.SICOOB_CLIENT_ID,
    scope: SCOPES,
  }).toString();
  const r = await req(
    {
      host: AUTH_HOST,
      path: AUTH_PATH,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(form),
      },
    },
    form,
  );
  if (r.status !== 200) throw new Error(`OAuth falhou (${r.status})`);
  const j = JSON.parse(r.text);
  token = j.access_token;
  tokenExp = Date.now() + j.expires_in * 1000;
  return token;
}

function validSignature(ts, sig, raw) {
  if (!ts || !sig || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const exp = crypto.createHmac("sha256", SECRET).update(`${ts}.${raw}`).digest("hex");
  const a = Buffer.from(exp),
    b = Buffer.from(String(sig));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const send = (res, status, obj) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(typeof obj === "string" ? obj : JSON.stringify(obj));
};

http
  .createServer((req0, res) => {
    if (req0.method === "GET" && req0.url === "/health") return send(res, 200, { ok: true });
    if (req0.method !== "POST" || req0.url !== "/pix")
      return send(res, 404, { error: "not_found" });
    let raw = "";
    req0.on("data", (c) => {
      raw += c;
      if (raw.length > 64000) req0.destroy();
    });
    req0.on("end", async () => {
      if (
        !validSignature(req0.headers["x-franco-timestamp"], req0.headers["x-franco-signature"], raw)
      )
        return send(res, 401, { error: "assinatura inválida" });
      let p;
      try {
        p = JSON.parse(raw);
      } catch {
        return send(res, 400, { error: "json inválido" });
      }
      if (
        !["GET", "PUT", "POST", "PATCH"].includes(p.method) ||
        typeof p.path !== "string" ||
        !ALLOWED.test(p.path)
      )
        return send(res, 400, { error: "chamada não permitida" });
      try {
        const t = await getToken();
        const body = p.body == null ? null : JSON.stringify(p.body);
        const r = await req(
          {
            host: API_HOST,
            path: API_BASE + p.path,
            method: p.method,
            headers: {
              Authorization: `Bearer ${t}`,
              client_id: process.env.SICOOB_CLIENT_ID,
              "Content-Type": "application/json",
              ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}),
            },
          },
          body,
        );
        send(res, r.status, r.text || "{}");
      } catch (e) {
        console.error("erro na ponte:", e.message); // sem payload, sem credenciais
        send(res, 502, { error: "falha ao falar com o Sicoob" });
      }
    });
  })
  .listen(Number(process.env.PORT || 8443), () => console.log("Ponte Sicoob no ar"));
