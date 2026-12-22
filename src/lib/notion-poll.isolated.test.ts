import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";

const mocked = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("./notion-sync.server", () => ({ runNotionSync: mocked.run }));
import { pollNotionIfDue } from "./notion-poll.server";

const NOW = Date.parse("2026-12-22T15:00:00Z");

function memorySettings(initial: Record<string, unknown>) {
  let value = structuredClone(initial);
  let writes = 0;
  const from = (table: string) => {
    if (table !== "site_settings") throw new Error("Unexpected table: " + table);
    let update: Record<string, unknown> | null = null;
    const filters: { field: string; expected: unknown }[] = [];
    const query = {
      select: (..._args: unknown[]) => query,
      update: (payload: { value: Record<string, unknown> }) => {
        update = structuredClone(payload.value);
        return query;
      },
      eq: (field: string, expected: unknown) => {
        filters.push({ field, expected: structuredClone(expected) });
        return query;
      },
      maybeSingle: async () => ({ data: { value: structuredClone(value) }, error: null }),
      then: <T>(resolve: (result: unknown) => T) => {
        const matches = filters.every((f) => {
          if (f.field === "key") return f.expected === "notion_sync";
          if (f.field === "value") return JSON.stringify(value) === f.expected;
          return false;
        });
        if (update !== null && matches) {
          value = update;
          writes++;
          return Promise.resolve({ data: [{ key: "notion_sync" }], error: null }).then(resolve);
        }
        return Promise.resolve({ data: [], error: null }).then(resolve);
      },
    };
    return query;
  };
  return { db: { from }, getValue: () => value, getWrites: () => writes };
}

beforeEach(() => {
  vi.stubEnv("NOTION_SYNC_AUTO_ENABLED", "");
  vi.stubEnv("NOTION_DIRECT_API_KEY", "");
  vi.stubEnv("NOTION_API_KEY", "");
  vi.stubEnv("LOVABLE_API_KEY", "");
  mocked.run.mockReset();
  mocked.run.mockResolvedValue({ ok: true });
});
afterEach(() => vi.unstubAllEnvs());

describe("Notion scheduler (isolated; never contacts live stock)", () => {
  it("is disabled by default", async () => {
    const store = memorySettings({});
    expect(await pollNotionIfDue(store.db, NOW)).toEqual({ status: "disabled" });
    expect(store.getWrites()).toBe(0);
  });
  it("refuses to run without server credentials", async () => {
    vi.stubEnv("NOTION_SYNC_AUTO_ENABLED", "true");
    const store = memorySettings({});
    expect(await pollNotionIfDue(store.db, NOW)).toEqual({ status: "unconfigured" });
    expect(store.getWrites()).toBe(0);
  });
  it("respects the Admin pause and the thirty-minute interval", async () => {
    vi.stubEnv("NOTION_SYNC_AUTO_ENABLED", "true");
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-test-key");
    expect(await pollNotionIfDue(memorySettings({ paused: true }).db, NOW)).toEqual({
      status: "paused",
    });
    const store = memorySettings({
      last_auto_attempt_at: new Date(NOW - 25 * 60_000).toISOString(),
    });
    expect(await pollNotionIfDue(store.db, NOW)).toEqual({ status: "not_due" });
    expect(mocked.run).not.toHaveBeenCalled();
  });
  it("executes once and releases its lease without altering other settings", async () => {
    vi.stubEnv("NOTION_SYNC_AUTO_ENABLED", "true");
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-test-key");
    const store = memorySettings({ paused: false, custom: "preserved" });
    expect(await pollNotionIfDue(store.db, NOW)).toEqual({ status: "synced" });
    expect(mocked.run).toHaveBeenCalledWith(store.db, "poll", null);
    expect(store.getValue()).toMatchObject({ custom: "preserved", paused: false });
    expect(store.getValue()).not.toHaveProperty("auto_lease_id");
    expect(await pollNotionIfDue(store.db, NOW + 60_000)).toEqual({ status: "not_due" });
    expect(mocked.run).toHaveBeenCalledTimes(1);
  });
  it("lets only one concurrent invocation obtain the same lock", async () => {
    vi.stubEnv("NOTION_SYNC_AUTO_ENABLED", "true");
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-test-key");
    const store = memorySettings({});
    const results = await Promise.all([
      pollNotionIfDue(store.db, NOW),
      pollNotionIfDue(store.db, NOW),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["locked", "synced"]);
    expect(mocked.run).toHaveBeenCalledTimes(1);
  });
  it("keeps the next retry safe when Notion fails", async () => {
    vi.stubEnv("NOTION_SYNC_AUTO_ENABLED", "true");
    vi.stubEnv("NOTION_DIRECT_API_KEY", "fictional-test-key");
    mocked.run.mockRejectedValue(new Error("fictional provider error"));
    const store = memorySettings({ paused: false });
    expect(await pollNotionIfDue(store.db, NOW)).toEqual({ status: "error" });
    expect(store.getValue()).not.toHaveProperty("auto_lease_id");
    expect(await pollNotionIfDue(store.db, NOW + 5 * 60_000)).toEqual({ status: "not_due" });
    expect(mocked.run).toHaveBeenCalledTimes(1);
  });
});
