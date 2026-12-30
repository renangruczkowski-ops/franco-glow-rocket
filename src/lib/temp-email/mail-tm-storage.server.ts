import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { TempEmailError } from "./types";
import type { MailTmCredentials, MailTmSessionStore } from "./mail-tm.server";

export const MAILBOX_LIFETIME_MS = 3600000;
export const MAILBOX_PURGE_MS = 86400000;
export const MAIL_TM_DISPATCH_DEADLINE_MS = 4000;
const credentialsSchema = z.object({
  id: z.string(),
  address: z.string().email(),
  password: z.string().min(1),
  token: z.string(),
});
const encoder = new TextEncoder();
const toBase64 = (value: Uint8Array) =>
  btoa(Array.from(value, (c) => String.fromCharCode(c)).join(""));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
export const mailboxAad = (owner: string, session: string) => `mail-tm:v1:${owner}:${session}`;
export function mailboxReadable(status: string, expiresAt: string, now = Date.now()) {
  return status === "active" && Date.parse(expiresAt) > now;
}
export function mailboxAdminAllowed(roles: string[], active: boolean) {
  return active && roles.some((role) => role === "admin" || role === "super_admin");
}
async function key(secret: string) {
  if (secret.length < 64) throw new TempEmailError("not_configured", "key_unavailable");
  const raw = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function encryptMailbox(value: MailTmCredentials, aad: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(aad) },
    await key(secret),
    encoder.encode(JSON.stringify(value)),
  );
  return { ciphertext: toBase64(new Uint8Array(ciphertext)), iv: toBase64(iv), key_version: 1 };
}
export async function decryptMailbox(
  row: { ciphertext: string; iv: string },
  aad: string,
  secret: string,
): Promise<MailTmCredentials> {
  try {
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(row.iv), additionalData: encoder.encode(aad) },
      await key(secret),
      fromBase64(row.ciphertext),
    );
    return credentialsSchema.parse(JSON.parse(new TextDecoder().decode(clear)));
  } catch {
    throw new TempEmailError("provider_error", "credentials_unavailable");
  }
}

/** Construct only inside an authorized server handler; no globals or browser credentials. */
export function createMailTmStorage(db: SupabaseClient<Database>, owner: string, lease: string) {
  const secret = process.env["TEMP_EMAIL_CREDENTIALS_KEY_V1"];
  if (!secret) throw new TempEmailError("not_configured", "key_unavailable");
  const readRow = async () => {
    const result = await db
      .from("temp_email_mailboxes")
      .select("*")
      .eq("owner_id", owner)
      .eq("lease_id", lease)
      .single();
    if (
      result.error ||
      !result.data ||
      !result.data.lease_until ||
      !(Date.parse(result.data.lease_until) > Date.now())
    )
      throw new TempEmailError("provider_error", "session_unavailable");
    return result.data;
  };
  const writeStatus = async (status: "creating" | "active" | "cleanup_pending") => {
    const result = await db
      .from("temp_email_mailboxes")
      .update({ status })
      .eq("owner_id", owner)
      .eq("lease_id", lease)
      .select("owner_id")
      .single();
    if (result.error || !result.data)
      throw new TempEmailError("provider_error", "session_unavailable");
  };
  const sessions: MailTmSessionStore = {
    async read(requestedOwner) {
      if (requestedOwner !== owner) throw new TempEmailError("forbidden", "owner_mismatch");
      const row = await readRow();
      if (!row.ciphertext || !row.iv) return null;
      return decryptMailbox(
        { ciphertext: row.ciphertext, iv: row.iv },
        mailboxAad(owner, row.session_id),
        secret,
      );
    },
    async write(requestedOwner, value) {
      if (requestedOwner !== owner) throw new TempEmailError("forbidden", "owner_mismatch");
      const row = await readRow();
      const encrypted = await encryptMailbox(value, mailboxAad(owner, row.session_id), secret);
      const result = await db
        .from("temp_email_mailboxes")
        .update({ ...encrypted, status: value.id && value.token ? "active" : "creating" })
        .eq("owner_id", owner)
        .eq("lease_id", lease)
        .select("owner_id")
        .single();
      if (result.error || !result.data)
        throw new TempEmailError("provider_error", "session_unavailable");
    },
    async clear(requestedOwner) {
      if (requestedOwner !== owner) throw new TempEmailError("forbidden", "owner_mismatch");
      // Keep the claimed placeholder until the operation finishes: no concurrent replacement.
      const now = Date.now();
      const result = await db
        .from("temp_email_mailboxes")
        .update({
          ciphertext: null,
          iv: null,
          session_id: crypto.randomUUID(),
          status: "creating",
          created_at: new Date(now).toISOString(),
          expires_at: new Date(now + MAILBOX_LIFETIME_MS).toISOString(),
          purge_after: new Date(now + MAILBOX_PURGE_MS).toISOString(),
        })
        .eq("owner_id", owner)
        .eq("lease_id", lease)
        .select("owner_id")
        .single();
      if (result.error || !result.data)
        throw new TempEmailError("provider_error", "session_unavailable");
    },
  };
  let dispatchDeadline: number | null = null;
  const acquirePermit = async () => {
    // Database retains 8 reservations for 5s. Starting BEFORE the RPC includes
    // its latency and leaves at most 4s between issuance and actual dispatch.
    dispatchDeadline = null;
    const deadline = performance.now() + MAIL_TM_DISPATCH_DEADLINE_MS;
    const result = await db.rpc("temp_email_mail_tm_take_permit");
    const permit = result.data?.[0];
    if (result.error || !permit) throw new TempEmailError("provider_error", "quota_unavailable");
    if (!permit.allowed)
      throw new TempEmailError(
        "rate_limited",
        "shared_limit",
        Math.max(1, Math.ceil(permit.retry_after_ms / 1000)),
      );
    if (performance.now() >= deadline)
      throw new TempEmailError("rate_limited", "permit_expired", 1);
    dispatchDeadline = deadline;
  };
  const consumeDispatchPermit = () => {
    // Synchronous one-shot check at the transport boundary, not just RPC return.
    // Discarded/expired permits are never refunded, renewed or reused.
    const deadline = dispatchDeadline;
    dispatchDeadline = null;
    if (deadline === null || performance.now() >= deadline)
      throw new TempEmailError("rate_limited", "permit_expired", 1);
  };
  const backoff = async (seconds: number) => {
    const result = await db.rpc("temp_email_mail_tm_backoff", {
      p_seconds: Math.min(86400, Math.max(1, Math.ceil(seconds))),
    });
    if (result.error) throw new TempEmailError("provider_error", "quota_unavailable");
  };
  const assertReadable = async () => {
    const row = await readRow();
    if (!mailboxReadable(row.status, row.expires_at))
      throw new TempEmailError("not_found", "inbox_expired");
  };
  return {
    sessions,
    acquirePermit,
    consumeDispatchPermit,
    backoff,
    assertReadable,
    readRow,
    writeStatus,
  };
}
