import { describe, expect, it, vi } from "vitest";
import { createMailHiHiProvider } from "./mailhihi.server";

const domains = () =>
  Response.json({
    status: "success",
    data: [
      { domain_name: "example.com" },
      { domain_name: "example.com" },
      { domain_name: "open.test" },
    ],
  });
describe("MailHiHi documented receive-only contract", () => {
  it("reads the selected username and domain without replacing them", async () => {
    const transport = vi.fn(async (url, init) => {
      if (String(url).endsWith("/api/domain_list")) return domains();
      expect(new URLSearchParams(String(init?.body)).get("username")).toBe("kauana");
      expect(new URLSearchParams(String(init?.body)).get("domain")).toBe("open.test");
      return Response.json({ result: [], server_time: "2026-11-01 04:00:00" });
    });
    expect(
      (
        await createMailHiHiProvider(transport).createInbox({
          username: "kauana",
          domain: "open.test",
        })
      ).address,
    ).toBe("kauana@open.test");
  });
  it("rejects unlisted domains without querying the mailbox", async () => {
    const transport = vi.fn(async () => domains());
    await expect(
      createMailHiHiProvider(transport).createInbox({
        username: "kauana",
        domain: "unlisted.test",
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("deduplicates domains", async () => {
    const p = createMailHiHiProvider(vi.fn(async () => domains()));
    expect(await p.domains()).toEqual(["example.com", "open.test"]);
  });
  it("generates locally and skips token domains without credentials or creation endpoint", async () => {
    const calls: Array<{ url: string; body: string }> = [];
    const p = createMailHiHiProvider(
      vi.fn(async (url, init) => {
        calls.push({ url: String(url), body: String(init?.body ?? "") });
        if (String(url).endsWith("/api/domain_list")) return domains();
        const body = new URLSearchParams(String(init?.body));
        return body.get("domain") === "example.com"
          ? Response.json({ error: "Auth_Token" })
          : Response.json({ result: [], server_time: "2026-10-28 12:00:00" });
      }),
    );
    const box = await p.createInbox();
    expect(box.address).toMatch(/^[a-z]{5,7}\d{3}@open.test$/);
    expect(calls.map((c) => c.url)).toEqual([
      "https://mailhihi.com/api/domain_list",
      "https://mailhihi.com/messages",
      "https://mailhihi.com/messages",
    ]);
    expect(calls.every((c) => !c.body.includes("token="))).toBe(true);
  });
  it("lists and opens only an id returned by the same mailbox, with form encoding", async () => {
    const transport = vi.fn(async (url, init) => {
      if (String(url).endsWith("/api/domain_list")) return domains();
      expect(init?.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
      const body = new URLSearchParams(String(init?.body));
      expect(body.get("username")).toBe("franco123");
      expect(body.get("domain")).toBe("open.test");
      if (body.has("id"))
        return new Response("<p>Mensagem real</p><script>window.bad=true</script>");
      return Response.json({
        result: [
          { id: 42, subject: "Teste", from: "sender@example.com", date: "2026-10-28 12:00:00" },
        ],
        server_time: "2026-10-28 12:05:00",
      });
    });
    const p = createMailHiHiProvider(transport);
    expect(await p.listMessages("franco123@open.test")).toEqual([
      {
        id: "42",
        subject: "Teste",
        from: "sender@example.com",
        receivedAt: "2026-10-28T12:00:00",
        read: false,
      },
    ]);
    expect((await p.getMessage("franco123@open.test", "42")).html).toContain(
      "<p>Mensagem real</p>",
    );
    await expect(p.getMessage("franco123@open.test", "other")).rejects.toMatchObject({
      code: "not_found",
    });
  });
  it("exposes HTTP errors and rejects malformed results instead of pretending an empty inbox", async () => {
    await expect(
      createMailHiHiProvider(vi.fn(async () => new Response("error", { status: 503 }))).domains(),
    ).rejects.toThrow("HTTP 503");
    const p = createMailHiHiProvider(
      vi.fn(async (url) =>
        String(url).endsWith("/api/domain_list") ? domains() : Response.json({ status: "1" }),
      ),
    );
    await expect(p.listMessages("franco123@open.test")).rejects.toThrow(
      "resposta da caixa inválida",
    );
  });
  it("closing does not invent a delete endpoint", async () => {
    const transport = vi.fn();
    await createMailHiHiProvider(transport).closeInbox("franco123@open.test");
    expect(transport).not.toHaveBeenCalled();
  });
});
