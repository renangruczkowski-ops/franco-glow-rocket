/**
 * Verificação da assinatura dos avisos Binance Pay (Webhook Common Rules + Query Certificate).
 * payload = timestamp + "\n" + nonce + "\n" + corpoBruto + "\n"; assinatura Base64; RSA PKCS#1 v1.5 + SHA256
 * com a chave pública "certPublic" cujo "certSerial" coincide com o cabeçalho BinancePay-Certificate-SN.
 * Regras do projeto (não definidas na documentação): horário até 5 min no futuro; avisos assinados de até 24 h
 * no passado são aceitos (reenvios do Binance podem manter o horário original — repetir é inofensivo porque
 * o pagamento é sempre reconsultado e a confirmação é idempotente); cache de 1 h; nova busca de certificado
 * desconhecido no máximo a cada 60 s. Chave pública aceita PEM (SPKI ou PKCS#1 "RSA PUBLIC KEY"),
 * com "\n" literais escapados, ou Base64 puro sem cabeçalho.
 */
export type BinanceCert = { certSerial: string; certPublic: string };
export type CertFetcher = () => Promise<BinanceCert[]>;
export type VerifyResult =
  | { ok: true; resent?: boolean }
  | {
      ok: false;
      reason:
        | "missing_headers"
        | "invalid_headers"
        | "timestamp"
        | "unknown_cert"
        | "cert_fetch_failed"
        | "bad_signature";
    };

export const SIGNATURE_WINDOW_MS = 5 * 60_000;
export const RESEND_MAX_AGE_MS = 24 * 60 * 60_000;
const CACHE_TTL_MS = 60 * 60_000;
const REFETCH_MIN_MS = 60_000;

const NONCE_RE = /^[A-Za-z0-9]{32}$/;
const TS_RE = /^\d{13}$/;
const SN_RE = /^[A-Za-z0-9]{8,128}$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function b64ToBytes(s: string) {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function derLen(n: number) {
  if (n < 0x80) return [n];
  const b: number[] = [];
  while (n > 0) {
    b.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | b.length, ...b];
}
/** Envolve uma chave RSA PKCS#1 no formato SPKI exigido pelo WebCrypto. */
function pkcs1ToSpki(pkcs1: Uint8Array) {
  const algId = [
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ];
  const bitStr = [0x03, ...derLen(pkcs1.length + 1), 0x00, ...pkcs1];
  const seq = [...algId, ...bitStr];
  return new Uint8Array([0x30, ...derLen(seq.length), ...seq]);
}

export function normalizePublicKey(raw: string): Uint8Array<ArrayBuffer> {
  const text = raw.replace(/\\r/g, "").replace(/\\n/g, "\n").trim();
  const isPkcs1 = /-----BEGIN RSA PUBLIC KEY-----/.test(text);
  const body = text.replace(/-----(BEGIN|END) [A-Z ]+-----/g, "").replace(/\s+/g, "");
  if (!body || !B64_RE.test(body)) throw new Error("chave pública inválida");
  const der = b64ToBytes(body);
  // Base64 puro: PKCS#1 começa com SEQUENCE seguida de INTEGER (módulo); SPKI, com SEQUENCE seguida de SEQUENCE.
  const seemsPkcs1 =
    isPkcs1 ||
    (der[0] === 0x30 && der[(der[1] ?? 0) & 0x80 ? 2 + ((der[1] ?? 0) & 0x7f) : 2] === 0x02);
  return seemsPkcs1 ? new Uint8Array(pkcs1ToSpki(der)) : der;
}

async function importKey(raw: string) {
  return crypto.subtle.importKey(
    "spki",
    normalizePublicKey(raw),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
}

export function createVerifier(fetchCerts: CertFetcher, now: () => number = Date.now) {
  let cache = new Map<string, CryptoKey>();
  let fetchedAt = 0;
  let lastAttempt = 0;

  async function refresh() {
    lastAttempt = now();
    const certs = await fetchCerts();
    const next = new Map<string, CryptoKey>();
    for (const c of certs) {
      if (!c?.certSerial || !c?.certPublic) continue;
      try {
        next.set(String(c.certSerial), await importKey(c.certPublic));
      } catch {
        /* chave ilegível: ignorada, SN fica desconhecido */
      }
    }
    cache = next;
    fetchedAt = now();
  }

  return async function verify(headers: Headers, rawBody: string): Promise<VerifyResult> {
    const sn = headers.get("BinancePay-Certificate-SN");
    const nonce = headers.get("BinancePay-Nonce");
    const ts = headers.get("BinancePay-Timestamp");
    const sig = headers.get("BinancePay-Signature");
    if (!sn || !nonce || !ts || !sig) return { ok: false, reason: "missing_headers" };
    if (
      !SN_RE.test(sn) ||
      !NONCE_RE.test(nonce) ||
      !TS_RE.test(ts) ||
      sig.length > 2048 ||
      !B64_RE.test(sig)
    )
      return { ok: false, reason: "invalid_headers" };
    const age = now() - Number(ts);
    if (age < -SIGNATURE_WINDOW_MS || age > RESEND_MAX_AGE_MS)
      return { ok: false, reason: "timestamp" };

    const expired = now() - fetchedAt > CACHE_TTL_MS;
    if (expired || (!cache.has(sn) && now() - lastAttempt > REFETCH_MIN_MS)) {
      try {
        await refresh();
      } catch {
        if (expired) cache = new Map();
        // Sem chave para este SN por falha de rede → erro temporário (Binance reenvia), não "desconhecido".
        if (!cache.has(sn)) return { ok: false, reason: "cert_fetch_failed" };
      }
    }
    const key = cache.get(sn);
    if (!key) return { ok: false, reason: "unknown_cert" };

    let sigBytes: Uint8Array<ArrayBuffer>;
    try {
      sigBytes = b64ToBytes(sig);
    } catch {
      return { ok: false, reason: "invalid_headers" };
    }
    const data = new TextEncoder().encode(`${ts}\n${nonce}\n${rawBody}\n`);
    const valid = await crypto.subtle
      .verify("RSASSA-PKCS1-v1_5", key, sigBytes, data)
      .catch(() => false);
    if (!valid) return { ok: false, reason: "bad_signature" };
    return age > SIGNATURE_WINDOW_MS ? { ok: true, resent: true } : { ok: true };
  };
}
