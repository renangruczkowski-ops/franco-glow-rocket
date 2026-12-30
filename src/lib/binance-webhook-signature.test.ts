import { beforeAll, describe, expect, it, vi } from "vitest";
import { createVerifier, type BinanceCert } from "./binance-webhook-signature";

/** Chaves fictícias geradas no teste; nenhuma credencial real. */
let keys: CryptoKeyPair;
let pem: string;
const NOW = 1_800_000_000_000;
const NONCE = "abcdefghijABCDEFGHIJ0123456789xy";
const BODY =
  '{"bizType":"PAY","bizIdStr":"1","bizStatus":"PAY_SUCCESS","data":"{\\"merchantTradeNo\\":\\"FO0123456789abcdef0123456789abcd\\"}"}';

beforeAll(async () => {
  keys = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", keys.publicKey));
  pem = `-----BEGIN PUBLIC KEY-----\n${btoa(String.fromCharCode(...spki))}\n-----END PUBLIC KEY-----`;
});

async function headers(body = BODY, o: Partial<Record<string, string | null>> = {}) {
  const ts = String(NOW);
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      keys.privateKey,
      new TextEncoder().encode(`${ts}\n${NONCE}\n${body}\n`),
    ),
  );
  const base: Record<string, string | null> = {
    "BinancePay-Certificate-SN": "fakecertsn0001",
    "BinancePay-Nonce": NONCE,
    "BinancePay-Timestamp": ts,
    "BinancePay-Signature": btoa(String.fromCharCode(...sig)),
    ...o,
  };
  const h = new Headers();
  for (const [k, v] of Object.entries(base)) if (v !== null) h.set(k, v);
  return h;
}

const certs = (): BinanceCert[] => [{ certSerial: "fakecertsn0001", certPublic: pem }];

describe("assinatura dos avisos Binance Pay", () => {
  it("aceita assinatura válida", async () => {
    expect(
      await createVerifier(
        async () => certs(),
        () => NOW,
      )(await headers(), BODY),
    ).toEqual({ ok: true });
  });
  it("rejeita corpo alterado", async () => {
    const h = await headers();
    expect(
      await createVerifier(
        async () => certs(),
        () => NOW,
      )(h, BODY.replace("PAY_SUCCESS", "PAY_SUCCESX")),
    ).toEqual({ ok: false, reason: "bad_signature" });
  });
  it("rejeita cabeçalhos ausentes sem buscar certificado", async () => {
    const fetcher = vi.fn(async () => certs());
    for (const k of [
      "BinancePay-Certificate-SN",
      "BinancePay-Nonce",
      "BinancePay-Timestamp",
      "BinancePay-Signature",
    ])
      expect(
        await createVerifier(fetcher, () => NOW)(await headers(BODY, { [k]: null }), BODY),
      ).toEqual({ ok: false, reason: "missing_headers" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("rejeita cabeçalhos inválidos", async () => {
    const v = createVerifier(
      async () => certs(),
      () => NOW,
    );
    for (const o of [
      { "BinancePay-Nonce": "curto" },
      { "BinancePay-Timestamp": "abc" },
      { "BinancePay-Signature": "%%%" },
      { "BinancePay-Certificate-SN": "sn com espaço" },
    ])
      expect(await v(await headers(BODY, o), BODY)).toEqual({
        ok: false,
        reason: "invalid_headers",
      });
  });
  it("rejeita horário 5 min no futuro ou acima de 24 h no passado, sem buscar certificado", async () => {
    const fetcher = vi.fn(async () => certs());
    expect(
      await createVerifier(fetcher, () => NOW - 5 * 60_000 - 1)(await headers(), BODY),
    ).toEqual({ ok: false, reason: "timestamp" });
    expect(
      await createVerifier(fetcher, () => NOW + 24 * 3600_000 + 1)(await headers(), BODY),
    ).toEqual({ ok: false, reason: "timestamp" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("aceita reenvio legítimo com horário original (6 min e 23 h depois), marcado como reenvio", async () => {
    for (const d of [6 * 60_000, 23 * 3600_000])
      expect(
        await createVerifier(
          async () => certs(),
          () => NOW + d,
        )(await headers(), BODY),
      ).toEqual({ ok: true, resent: true });
  });
  it("reenvio antigo com corpo alterado continua rejeitado", async () => {
    expect(
      await createVerifier(
        async () => certs(),
        () => NOW + 3600_000,
      )(await headers(), BODY.replace("PAY_SUCCESS", "PAY_SUCCESX")),
    ).toEqual({ ok: false, reason: "bad_signature" });
  });
  it("aceita chave em PEM com \\n escapado, Base64 puro e PKCS#1", async () => {
    const spkiB64 = pem.split("\n")[1]!;
    // PKCS#1 = conteúdo do BIT STRING do SPKI (pula cabeçalho de 24 bytes de uma chave RSA-2048)
    const spki = Uint8Array.from(atob(spkiB64), (c) => c.charCodeAt(0));
    const pkcs1 = btoa(String.fromCharCode(...spki.slice(24)));
    const variants = [
      pem.replace(/\n/g, "\\n"),
      spkiB64,
      `-----BEGIN RSA PUBLIC KEY-----\n${pkcs1}\n-----END RSA PUBLIC KEY-----`,
      pkcs1,
    ];
    for (const k of variants)
      expect(
        await createVerifier(
          async () => [{ certSerial: "fakecertsn0001", certPublic: k }],
          () => NOW,
        )(await headers(), BODY),
      ).toEqual({ ok: true });
  });
  it("chave ilegível não derruba as demais", async () => {
    const v = createVerifier(
      async () => [{ certSerial: "ruim0001", certPublic: "%%%" }, ...certs()],
      () => NOW,
    );
    expect(await v(await headers(), BODY)).toEqual({ ok: true });
  });
  it("falha de rede ao buscar SN novo com cache válido → erro temporário, não desconhecido", async () => {
    let t = NOW;
    let fail = false;
    const v = createVerifier(
      async () => {
        if (fail) throw new Error("rede");
        return certs();
      },
      () => t,
    );
    expect((await v(await headers(), BODY)).ok).toBe(true);
    fail = true;
    t = NOW + 2 * 60_000;
    expect(
      await v(await headers(BODY, { "BinancePay-Certificate-SN": "novocert0002" }), BODY),
    ).toEqual({ ok: false, reason: "cert_fetch_failed" });
    // certificado já em cache continua válido mesmo com a rede fora
    expect((await v(await headers(), BODY)).ok).toBe(true);
  });
  it("rejeita certificado desconhecido e limita novas buscas", async () => {
    const fetcher = vi.fn(async () => certs());
    const v = createVerifier(fetcher, () => NOW);
    expect(
      await v(await headers(BODY, { "BinancePay-Certificate-SN": "outrocert999" }), BODY),
    ).toEqual({ ok: false, reason: "unknown_cert" });
    expect(
      await v(await headers(BODY, { "BinancePay-Certificate-SN": "outrocert999" }), BODY),
    ).toEqual({ ok: false, reason: "unknown_cert" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("falha na obtenção do certificado rejeita", async () => {
    const v = createVerifier(
      async () => {
        throw new Error("rede");
      },
      () => NOW,
    );
    expect(await v(await headers(), BODY)).toEqual({ ok: false, reason: "cert_fetch_failed" });
  });
  it("renova certificado após expiração do cache (troca de chave)", async () => {
    let t = NOW;
    let list = [{ certSerial: "antigocert01", certPublic: pem }];
    const fetcher = vi.fn(async () => list);
    const v = createVerifier(fetcher, () => t);
    expect(
      (await v(await headers(BODY, { "BinancePay-Certificate-SN": "antigocert01" }), BODY)).ok,
    ).toBe(true);
    list = certs();
    t = NOW + 61 * 60_000;
    // assinatura com horário compatível ao novo "agora"
    const ts = String(t);
    const sig = new Uint8Array(
      await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        keys.privateKey,
        new TextEncoder().encode(`${ts}\n${NONCE}\n${BODY}\n`),
      ),
    );
    const h = new Headers({
      "BinancePay-Certificate-SN": "fakecertsn0001",
      "BinancePay-Nonce": NONCE,
      "BinancePay-Timestamp": ts,
      "BinancePay-Signature": btoa(String.fromCharCode(...sig)),
    });
    expect(await v(h, BODY)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
