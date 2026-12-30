import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { TempEmailError } from "./types";
import { createMailTmProvider } from "./mail-tm.server";
import { createMailTmStorage } from "./mail-tm-storage.server";
import type { TempEmailServerProvider } from "./provider-registry.server";

/** Prepared, but only reachable after a separately authorized provider activation. */
export async function withMailTmMailbox<T>(
  db: SupabaseClient<Database>,
  owner: string,
  fn: (provider: TempEmailServerProvider) => Promise<T>,
): Promise<T> {
  const lease = crypto.randomUUID();
  const claim = await db.rpc("temp_email_mailbox_claim", { p_owner: owner, p_lease: lease });
  if (claim.error || !claim.data)
    throw new TempEmailError("provider_error", "inbox_busy_or_indeterminate");
  try {
    const store = createMailTmStorage(db, owner, lease);
    const started = performance.now();
    const provider = createMailTmProvider({
      ownerId: owner,
      sessions: store.sessions,
      acquirePermit: store.acquirePermit,
      onRateLimit: store.backoff,
      fetchImpl: async (input, init) => {
        const remaining = 90000 - (performance.now() - started);
        if (remaining <= 0) throw new TempEmailError("provider_error", "operation_deadline");
        // Bodies/headers/errors deliberately never instrumented or logged here.
        const options = {
          ...init,
          signal: AbortSignal.timeout(Math.max(1, Math.min(15000, remaining))),
        };
        store.consumeDispatchPermit();
        return fetch(input, options);
      },
    });
    const guarded: TempEmailServerProvider = {
      id: provider.id,
      async currentInbox() {
        const row = await store.readRow();
        if (row.status !== "active" || Date.parse(row.expires_at) <= Date.now()) return null;
        const inbox = await provider.currentInbox();
        return inbox ? { ...inbox, expiresAt: row.expires_at } : null;
      },
      async createInbox() {
        const previous = await store.sessions.read(owner);
        if (previous?.id && previous.token) await store.writeStatus("cleanup_pending");
        const inbox = await provider.createInbox();
        return { ...inbox, expiresAt: (await store.readRow()).expires_at };
      },
      async listMessages(address) {
        await store.assertReadable();
        return provider.listMessages(address);
      },
      async getMessage(address, id) {
        await store.assertReadable();
        return provider.getMessage(address, id);
      },
      async closeInbox(address) {
        await store.writeStatus("cleanup_pending");
        await provider.closeInbox(address);
      },
    };
    return await fn(guarded);
  } finally {
    // Failed release leaves lease behind; claim fails closed, no automatic remote recreation.
    const released = await db.rpc("temp_email_mailbox_release", { p_owner: owner, p_lease: lease });
    if (released.error) throw new TempEmailError("provider_error", "session_unavailable");
  }
}
