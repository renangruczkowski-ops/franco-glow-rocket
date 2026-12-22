import { randomUUID } from "node:crypto";

// Supabase's dynamic table query is intentionally abstracted for isolated testing.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };
type PollSettings = {
  paused?: boolean;
  last_auto_attempt_at?: string | null;
  auto_lease_until?: string | null;
  auto_lease_id?: string | null;
};

const INTERVAL_MS = 30 * 60_000;
const LEASE_MS = 10 * 60_000;

/**
 * The existing authenticated one-minute cron invokes this helper. A JSONB
 * compare-and-swap on site_settings makes only one concurrent invocation win.
 * The sync remains disabled until the cloned store's stock ownership is checked.
 */
export async function pollNotionIfDue(db: Db, now = Date.now()) {
  if (process.env["NOTION_SYNC_AUTO_ENABLED"] !== "true") {
    return { status: "disabled" as const };
  }
  if (
    !process.env["NOTION_DIRECT_API_KEY"]?.trim() &&
    !(process.env["LOVABLE_API_KEY"]?.trim() && process.env["NOTION_API_KEY"]?.trim())
  ) {
    return { status: "unconfigured" as const };
  }

  const { data: stored, error: readError } = await db
    .from("site_settings")
    .select("value")
    .eq("key", "notion_sync")
    .maybeSingle();
  if (readError || !stored || typeof stored.value !== "object" || stored.value === null) {
    return { status: "settings_unavailable" as const };
  }
  const settings = stored.value as PollSettings;
  if (settings.paused) return { status: "paused" as const };

  const lastAttempt = Date.parse(settings.last_auto_attempt_at || "");
  const leaseUntil = Date.parse(settings.auto_lease_until || "");
  if (Number.isFinite(lastAttempt) && now - lastAttempt < INTERVAL_MS) {
    return { status: "not_due" as const };
  }
  if (Number.isFinite(leaseUntil) && leaseUntil > now) {
    return { status: "locked" as const };
  }

  const leaseId = randomUUID();
  const claimed = {
    ...settings,
    last_auto_attempt_at: new Date(now).toISOString(),
    auto_lease_until: new Date(now + LEASE_MS).toISOString(),
    auto_lease_id: leaseId,
  };
  const { data: updated, error: claimError } = await db
    .from("site_settings")
    .update({ value: claimed })
    .eq("key", "notion_sync")
    .eq("value", JSON.stringify(stored.value))
    .select("key");
  if (claimError || !updated?.length) return { status: "locked" as const };

  try {
    const { runNotionSync } = await import("./notion-sync.server");
    const result = await runNotionSync(db, "poll", null);
    return { status: result.ok ? ("synced" as const) : ("skipped" as const) };
  } catch {
    // runNotionSync records its own error; never leak provider details in cron output.
    return { status: "error" as const };
  } finally {
    // Do not overwrite an intervening Admin pause or a newer lock.
    const { data: current } = await db
      .from("site_settings")
      .select("value")
      .eq("key", "notion_sync")
      .maybeSingle();
    if (current?.value?.auto_lease_id === leaseId) {
      const { auto_lease_until, auto_lease_id, ...rest } = current.value as PollSettings;
      void auto_lease_until;
      void auto_lease_id;
      await db
        .from("site_settings")
        .update({ value: rest })
        .eq("key", "notion_sync")
        .eq("value", JSON.stringify(current.value));
    }
  }
}
