// Criptografia AES-256-GCM das credenciais de proxy. Chave: PROXY_CREDENTIALS_KEY (servidor).
const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(u: Uint8Array) {
  return Buffer.from(u).toString("base64");
}
function unb64(s: string) {
  return new Uint8Array(Buffer.from(s, "base64"));
}

async function keyFrom(secret: string | undefined): Promise<CryptoKey> {
  if (!secret || secret.length < 32) throw new Error("Chave de credenciais não configurada.");
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(secret));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** aad amarra o texto cifrado ao pedido+proxy: mover a linha para outro pedido quebra a leitura. */
export async function encryptCredential(
  plain: string,
  aad: string,
  secret = process.env["PROXY_CREDENTIALS_KEY"],
) {
  const key = await keyFrom(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(aad) },
    key,
    enc.encode(plain),
  );
  return { ciphertext: b64(new Uint8Array(ct)), iv: b64(iv), key_version: 1 };
}

export async function decryptCredential(
  row: { ciphertext: string; iv: string },
  aad: string,
  secret = process.env["PROXY_CREDENTIALS_KEY"],
) {
  const key = await keyFrom(secret);
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(row.iv), additionalData: enc.encode(aad) },
    key,
    unb64(row.ciphertext),
  );
  return dec.decode(pt);
}

export function credentialAad(subscriptionId: string, supplierProxyId: string) {
  return `${subscriptionId}:${supplierProxyId}`;
}
