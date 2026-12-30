import { describe, it, expect, vi } from "vitest";
import { createMailTmProvider, type MailTmCredentials } from "./mail-tm.server";
import { consumeMailTmPermit } from "./mail-tm-limit";

const stored: MailTmCredentials = {
  id: "account-1",
  address: "demo@example.invalid",
  password: "fixture-password",
  token: "fixture-token",
};
function setup(responses: Response[] = [], existing: MailTmCredentials | null = stored) {
  const rows = new Map<string, MailTmCredentials>();
  if (existing) rows.set("admin-a", existing);
  const transport = vi.fn<typeof fetch>(
    async () => responses.shift() ?? new Response(null, { status: 500 }),
  );
  const sessions = {
    read: async (owner: string) => rows.get(owner) ?? null,
    write: async (owner: string, value: MailTmCredentials) => {
      rows.set(owner, value);
    },
    clear: async (owner: string) => {
      rows.delete(owner);
    },
  };
  const acquirePermit = vi.fn(async () => {});
  return {
    provider: createMailTmProvider({
      ownerId: "admin-a",
      sessions,
      acquirePermit,
      fetchImpl: transport,
    }),
    rows,
    transport,
    acquirePermit,
    sessions,
  };
}
const json = (data: unknown, status = 200) => Response.json(data, { status });
const message = {
  id: "message-1",
  from: { address: "sender@example.invalid" },
  subject: "Teste",
  createdAt: "2026-10-27T20:59:00Z",
  seen: false,
};

describe("Mail.tm — transporte somente simulado", () => {
  it("cria conta e token documentados, mantendo senha e token fora do DTO", async () => {
    const s = setup([], null);
    s.transport.mockImplementation(async (url, init) => {
      if (String(url).includes("/domains"))
        return json({
          "hydra:member": [{ domain: "example.invalid", isActive: true, isPrivate: false }],
        });
      const input = JSON.parse(String(init?.body)) as { address: string; password: string };
      if (String(url).endsWith("/accounts"))
        return json({ id: "account-1", address: input.address }, 201);
      return json({ id: "account-1", token: "fixture-token" });
    });
    const inbox = await s.provider.createInbox();
    expect(Object.keys(inbox).sort()).toEqual(["address", "expiresAt"]);
    expect(inbox.address).toMatch(/^[a-f0-9]{24}@example\.invalid$/);
    expect(s.rows.get("admin-a")?.password).toMatch(/^[a-f0-9]{64}$/);
    expect(s.acquirePermit).toHaveBeenCalledTimes(3);
    expect(s.transport.mock.calls.map(([url]) => url)).toEqual([
      "https://api.mail.tm/domains?page=1",
      "https://api.mail.tm/accounts",
      "https://api.mail.tm/token",
    ]);
  });
  it("bloqueia outro proprietário antes de chamar fornecedor", async () => {
    const s = setup();
    const other = createMailTmProvider({
      ownerId: "admin-b",
      sessions: s.sessions,
      acquirePermit: s.acquirePermit,
      fetchImpl: s.transport,
    });
    await expect(other.listMessages(stored.address)).rejects.toMatchObject({ code: "not_found" });
    expect(s.transport).not.toHaveBeenCalled();
  });
  it("bloqueia endereço diferente da sessão", async () => {
    const s = setup();
    await expect(s.provider.getMessage("other@example.invalid", "message-1")).rejects.toMatchObject(
      { code: "not_found" },
    );
    expect(s.transport).not.toHaveBeenCalled();
  });
  it("lista páginas documentadas", async () => {
    const s = setup([
      json({ "hydra:member": [message], "hydra:view": { "hydra:next": "/messages?page=2" } }),
      json({ "hydra:member": [] }),
    ]);
    expect(await s.provider.listMessages(stored.address)).toEqual([
      {
        id: "message-1",
        from: "sender@example.invalid",
        subject: "Teste",
        receivedAt: message.createdAt,
        read: false,
      },
    ]);
    expect(s.acquirePermit).toHaveBeenCalledTimes(2);
  });
  it("devolve conteúdo como texto, nunca objeto executável", async () => {
    const s = setup([
      json({ ...message, text: "Texto recebido", html: ["<script>alert(1)</script>"] }),
    ]);
    expect((await s.provider.getMessage(stored.address, message.id)).body).toBe("Texto recebido");
  });
  it("autenticação recusada não expõe o corpo do erro", async () => {
    const s = setup([json({ detail: "fixture-token" }, 401)]);
    await expect(s.provider.listMessages(stored.address)).rejects.toMatchObject({
      code: "provider_error",
      message: "authentication_failed",
    });
    expect(s.transport).toHaveBeenCalledTimes(1);
  });
  it("respeita 429 sem tentar novamente", async () => {
    const s = setup([new Response(null, { status: 429, headers: { "Retry-After": "42" } })]);
    await expect(s.provider.listMessages(stored.address)).rejects.toMatchObject({
      code: "rate_limited",
      retryAfterSec: 42,
    });
    expect(s.transport).toHaveBeenCalledTimes(1);
  });
  it("conta expirada/inexistente retorna not_found", async () => {
    const s = setup([new Response(null, { status: 404 })]);
    await expect(s.provider.listMessages(stored.address)).rejects.toMatchObject({
      code: "not_found",
    });
  });
  it("encerrar exclui a conta e limpa apenas sua sessão", async () => {
    const s = setup([new Response(null, { status: 204 })]);
    s.rows.set("admin-b", { ...stored, id: "other" });
    await s.provider.closeInbox(stored.address);
    expect(s.rows.has("admin-a")).toBe(false);
    expect(s.rows.has("admin-b")).toBe(true);
    expect(s.transport.mock.calls[0]?.[1]?.method).toBe("DELETE");
  });
  it("novo endereço só substitui o anterior após encerrar a conta anterior", async () => {
    const s = setup([new Response(null, { status: 429 })]);
    await expect(s.provider.createInbox()).rejects.toMatchObject({ code: "rate_limited" });
    expect(s.rows.get("admin-a")).toEqual(stored);
    expect(s.transport).toHaveBeenCalledTimes(1);
  });
  it("limite coordenado recusa transporte antes de qualquer consulta", async () => {
    const s = setup();
    s.acquirePermit.mockRejectedValue(new Error("permit denied"));
    await expect(s.provider.listMessages(stored.address)).rejects.toThrow("permit denied");
    expect(s.transport).not.toHaveBeenCalled();
  });
});
describe("Limite agregado Mail.tm", () => {
  it("aceita exatamente 8 consultas no segundo, somadas entre usuários", () => {
    let timestamps: number[] = [];
    for (let i = 0; i < 8; i++) {
      const result = consumeMailTmPermit(timestamps, i * 100);
      expect(result.allowed).toBe(true);
      timestamps = result.timestamps;
    }
    expect(consumeMailTmPermit(timestamps, 900).allowed).toBe(false);
    expect(consumeMailTmPermit(timestamps, 1000).allowed).toBe(true);
  });
});
