import { afterEach, describe, expect, it, vi } from "vitest";
import { createTempMailIoProvider, type TempMailFetch } from "./temp-mail-io.server";
import { TempEmailError } from "./types";

/**
 * Testes do conector Temp Mail com respostas SIMULADAS conforme a documentação oficial
 * (docs.temp-mail.io). Nenhuma chamada real é feita: o fetch é substituído.
 */

const KEY = "chave-de-teste";

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/** fetch simulado que responde por rota e registra as chamadas. */
function mockFetch(routes: Record<string, Response>) {
  const calls: { url: string; method: string; apiKey: string | null }[] = [];
  const fn: TempMailFetch = async (input, init) => {
    const url = String(input);
    calls.push({
      url,
      method: init?.method ?? "GET",
      apiKey: new Headers(init?.headers).get("X-API-Key"),
    });
    const path = decodeURIComponent(url.replace("https://api.temp-mail.io", ""));
    const hit = routes[`${init?.method ?? "GET"} ${path}`];
    if (!hit) throw new Error(`rota não simulada: ${init?.method ?? "GET"} ${path}`);
    return hit;
  };
  return { fn, calls };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("conector temp-mail.io (simulado)", () => {
  it("cria caixa: POST /v1/emails com X-API-Key e converte ttl em expiresAt", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", KEY);
    const { fn, calls } = mockFetch({
      "POST /v1/emails": jsonResponse(200, { email: "abc123@crepeau12.com", ttl: 86400 }),
    });
    const p = createTempMailIoProvider(fn);
    const inbox = await p.createInbox();
    expect(inbox.address).toBe("abc123@crepeau12.com");
    expect(inbox.expiresAt).not.toBeNull();
    expect(Date.parse(inbox.expiresAt!)).toBeGreaterThan(Date.now() + 86_000_000);
    expect(calls[0]).toMatchObject({ method: "POST", apiKey: KEY });
  });

  it("lista mensagens: GET /v1/emails/:email/messages mapeia para resumos", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", KEY);
    const { fn } = mockFetch({
      "GET /v1/emails/abc123@crepeau12.com/messages": jsonResponse(200, {
        messages: [
          {
            id: "m1",
            from: '"Service" <no-reply@service.com>',
            to: "abc123@crepeau12.com",
            subject: "Welcome!",
            body_text: "hi",
            created_at: "2023-12-16T10:00:00Z",
            attachments: [],
          },
        ],
      }),
    });
    const p = createTempMailIoProvider(fn);
    const list = await p.listMessages("abc123@crepeau12.com");
    expect(list).toEqual([
      {
        id: "m1",
        from: '"Service" <no-reply@service.com>',
        subject: "Welcome!",
        receivedAt: "2023-12-16T10:00:00Z",
        read: false,
      },
    ]);
  });

  it("abre mensagem: GET /v1/messages/:id prefere body_text", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", KEY);
    const { fn } = mockFetch({
      "GET /v1/messages/m1": jsonResponse(200, {
        id: "m1",
        from: "a@b.com",
        to: "abc123@crepeau12.com",
        subject: "Código",
        body_text: "Seu código é 5124",
        body_html: "<p>5124</p>",
        created_at: "2023-12-16T10:00:00Z",
        attachments: [],
      }),
    });
    const p = createTempMailIoProvider(fn);
    const msg = await p.getMessage("abc123@crepeau12.com", "m1");
    expect(msg.body).toBe("Seu código é 5124");
  });

  it("recusa mensagem de outra caixa (to diferente)", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", KEY);
    const { fn } = mockFetch({
      "GET /v1/messages/m9": jsonResponse(200, {
        id: "m9",
        from: "a@b.com",
        to: "outra@caixa.com",
        subject: "X",
        body_text: "segredo",
        created_at: "2023-12-16T10:00:00Z",
      }),
    });
    const p = createTempMailIoProvider(fn);
    await expect(p.getMessage("abc123@crepeau12.com", "m9")).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("encerra caixa: DELETE /v1/emails/:email", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", KEY);
    const { fn, calls } = mockFetch({
      "DELETE /v1/emails/abc123@crepeau12.com": jsonResponse(200, {}),
    });
    const p = createTempMailIoProvider(fn);
    await p.closeInbox("abc123@crepeau12.com");
    expect(calls[0]?.method).toBe("DELETE");
  });

  it("falha de autenticação (invalid_api_key) vira provider_error", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", "chave-errada");
    const { fn } = mockFetch({
      "POST /v1/emails": jsonResponse(401, {
        error: { type: "request_error", code: "invalid_api_key", detail: "Invalid API key" },
        meta: { request_id: "r1" },
      }),
    });
    const p = createTempMailIoProvider(fn);
    await expect(p.createInbox()).rejects.toSatisfy(
      (e) => e instanceof TempEmailError && e.code === "provider_error",
    );
  });

  it("limite de consultas (429 rate_limited) carrega retryAfterSec do header X-Ratelimit-Reset", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", KEY);
    const reset = Math.ceil(Date.now() / 1000) + 120;
    const { fn } = mockFetch({
      "GET /v1/emails/abc123@crepeau12.com/messages": jsonResponse(
        429,
        {
          error: {
            type: "request_error",
            code: "rate_limited",
            detail: "You have reached your rate limit.",
          },
          meta: { request_id: "r2" },
        },
        { "X-Ratelimit-Reset": String(reset) },
      ),
    });
    const p = createTempMailIoProvider(fn);
    await expect(p.listMessages("abc123@crepeau12.com")).rejects.toSatisfy(
      (e) =>
        e instanceof TempEmailError &&
        e.code === "rate_limited" &&
        typeof e.retryAfterSec === "number" &&
        e.retryAfterSec > 100 &&
        e.retryAfterSec <= 121,
    );
  });

  it("caixa expirada/excluída (not_found) vira erro not_found", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", KEY);
    const { fn } = mockFetch({
      "GET /v1/emails/expirada@crepeau12.com/messages": jsonResponse(404, {
        error: { type: "request_error", code: "not_found", detail: "Email not found" },
        meta: { request_id: "r3" },
      }),
    });
    const p = createTempMailIoProvider(fn);
    await expect(p.listMessages("expirada@crepeau12.com")).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("sem chave configurada, nenhuma chamada sai (falha antes do fetch)", async () => {
    vi.stubEnv("TEMP_MAIL_IO_API_KEY", "");
    let called = false;
    const fn: TempMailFetch = async () => {
      called = true;
      return jsonResponse(200, {});
    };
    const p = createTempMailIoProvider(fn);
    await expect(p.createInbox()).rejects.toMatchObject({ code: "provider_error" });
    expect(called).toBe(false);
  });
});
