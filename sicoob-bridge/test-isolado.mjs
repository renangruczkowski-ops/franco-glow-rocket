// Teste isolado: OAuth + mTLS + leitura (não cria cobrança, não move dinheiro).
// Uso: BRIDGE_URL=https://sua-ponte SICOOB_BRIDGE_SECRET=... node test-isolado.mjs
import crypto from "node:crypto";
const url = process.env.BRIDGE_URL,
  secret = process.env.SICOOB_BRIDGE_SECRET;
if (!url || !secret) {
  console.error("Defina BRIDGE_URL e SICOOB_BRIDGE_SECRET");
  process.exit(1);
}
const fim = new Date(),
  ini = new Date(fim - 3600_000);
const payload = JSON.stringify({
  method: "GET",
  path: `/cob?inicio=${ini.toISOString()}&fim=${fim.toISOString()}`,
  body: null,
});
const ts = String(Math.floor(Date.now() / 1000));
const sig = crypto.createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
const r = await fetch(url.replace(/\/$/, "") + "/pix", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Franco-Timestamp": ts,
    "X-Franco-Signature": sig,
  },
  body: payload,
});
console.log(
  "Status:",
  r.status,
  r.status === 200 ? "OK — OAuth + mTLS funcionando" : await r.text(),
);
