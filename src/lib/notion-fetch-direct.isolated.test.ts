import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchNotionBms } from "./notion-sync.server";

const SOURCE_ID = "238dc30a-318d-82d5-b333-872fff5aaf43";
const page = (id: string) => ({
  id,
  properties: {
    "Project name": { title: [{ plain_text: "BM example" }] },
    Categoria: { select: { name: "BM" } },
    Valor: { number: 150 },
  },
});
const response = (results: unknown[], has_more = false, next_cursor: string | null = null) =>
  new Response(JSON.stringify({ results, has_more, next_cursor }), { status: 200 });

beforeEach(() => {
  vi.stubEnv("NOTION_DIRECT_API_KEY", "");
  vi.stubEnv("NOTION_DATA_SOURCE_ID", "");
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubEnv("NOTION_API_KEY", "");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Unexpected network request");
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Notion direct integration (network mocked, no live inventory)", () => {
  it("uses the official API and never forwards a direct token to the gateway", async () => {
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-direct-key");
    vi.stubEnv("LOVABLE_API_KEY", "fictional-gateway-key");
    vi.stubEnv("NOTION_API_KEY", "fictional-legacy-key");
    const mock = vi.fn(async () => response([page("00000000-0000-4000-8000-000000000001")]));
    vi.stubGlobal("fetch", mock);
    const rows = await fetchNotionBms();
    expect(rows).toMatchObject([{ title: "BM example", priceCents: 15000, available: true }]);
    const [url, options] = mock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.notion.com/v1/data_sources/${SOURCE_ID}/query`);
    expect(options.method).toBe("POST");
    expect(options.headers).toMatchObject({
      Authorization: "Bearer fictional-direct-key",
      "Notion-Version": "2025-09-03",
    });
    expect(JSON.stringify(options)).not.toContain("fictional-legacy-key");
    expect(JSON.stringify(options)).not.toContain("fictional-gateway-key");
  });

  it("supports a configured data source with complete cursor pagination", async () => {
    const otherId = "00000000-0000-4000-8000-000000000099";
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-direct-key");
    vi.stubEnv("NOTION_DATA_SOURCE_ID", otherId);
    const mock = vi
      .fn()
      .mockResolvedValueOnce(
        response([page("00000000-0000-4000-8000-000000000001")], true, "cursor-2"),
      )
      .mockResolvedValueOnce(response([page("00000000-0000-4000-8000-000000000002")]));
    vi.stubGlobal("fetch", mock);
    const rows = await fetchNotionBms();
    expect(rows).toHaveLength(2);
    expect(mock).toHaveBeenCalledTimes(2);
    expect(mock.mock.calls[1]?.[0]).toBe(`https://api.notion.com/v1/data_sources/${otherId}/query`);
    expect(JSON.parse(mock.mock.calls[1]?.[1]?.body as string)).toMatchObject({
      start_cursor: "cursor-2",
    });
  });

  it("retains compatibility with the legacy gateway when direct key is absent", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "fictional-gateway-key");
    vi.stubEnv("NOTION_API_KEY", "fictional-legacy-key");
    const mock = vi.fn(async () => response([page("00000000-0000-4000-8000-000000000001")]));
    vi.stubGlobal("fetch", mock);
    await fetchNotionBms();
    const [url, options] = mock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      `https://connector-gateway.lovable.dev/notion/v1/data_sources/${SOURCE_ID}/query`,
    );
    expect(options.headers).toMatchObject({
      Authorization: "Bearer fictional-gateway-key",
      "X-Connection-Api-Key": "fictional-legacy-key",
    });
  });

  it("fails closed without server credentials and does not call the network", async () => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    await expect(fetchNotionBms()).rejects.toThrow("NOTION_DIRECT_API_KEY");
    expect(mock).not.toHaveBeenCalled();
  });

  it("rejects malformed data source ids before making requests", async () => {
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-direct-key");
    vi.stubEnv("NOTION_DATA_SOURCE_ID", "https://example.com/evil");
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    await expect(fetchNotionBms()).rejects.toThrow("Identificador da base");
    expect(mock).not.toHaveBeenCalled();
  });

  it("rejects an incomplete pagination response instead of treating it as complete", async () => {
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-direct-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response([page("00000000-0000-4000-8000-000000000001")], true)),
    );
    await expect(fetchNotionBms()).rejects.toThrow("Leitura do Notion incompleta");
  });
});
