import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import {
  TEMP_EMAIL_MESSAGES,
  TempEmailError,
  type TempEmailResult,
  type TempInbox,
  type TempMessageFull,
  type TempMessageSummary,
} from "@/lib/temp-email/types";
import { publicTempEmailEnabled, ownsTemporaryAddress } from "@/lib/temp-email/public-access";

/** Permissão usada pela tela /admin/email-temporario (mesma do menu Admin). */
const PERMISSION = "dashboard:read";
const address = z.string().trim().toLowerCase().email().max(254);

async function run<T>(
  context: {
    userId: string;
    claims: Record<string, unknown>;
    supabase: import("@supabase/supabase-js").SupabaseClient<
      import("@/integrations/supabase/types").Database
    >;
  },
  fn: (p: NonNullable<Awaited<ReturnType<typeof load>>>) => Promise<T>,
): Promise<TempEmailResult<T>> {
  try {
    const [role, superRole, profile] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
      context.supabase
        .from("profiles")
        .select("account_status")
        .eq("user_id", context.userId)
        .single(),
    ]);
    if (
      role.error ||
      superRole.error ||
      profile.error ||
      (!role.data && !superRole.data) ||
      profile.data?.account_status !== "active"
    )
      throw new Error("forbidden");
    await admin(context, PERMISSION, { silent: true });
  } catch {
    return { ok: false, code: "forbidden", message: TEMP_EMAIL_MESSAGES.forbidden };
  }
  try {
    // Only the MailHiHi preview provider is enabled; other connectors stay dormant.
    const provider = await load();
    if (!provider)
      return { ok: false, code: "not_configured", message: TEMP_EMAIL_MESSAGES.not_configured };
    return { ok: true, value: await fn(provider) };
  } catch (e) {
    if (e instanceof TempEmailError && e.message === "permit_expired")
      return {
        ok: false,
        code: "rate_limited",
        message:
          "A autorização de consulta venceu antes da chamada. Nenhuma nova chamada foi feita com essa autorização.",
        retryAfterSec: 1,
      };
    if (e instanceof TempEmailError)
      return { ok: false, code: e.code, message: e.message, retryAfterSec: e.retryAfterSec };
    // Provider exceptions may contain credentials or message content; never log their details.
    return { ok: false, code: "provider_error", message: TEMP_EMAIL_MESSAGES.provider_error };
  }
}
async function load() {
  const { resolveTempEmailProvider } = await import("@/lib/temp-email/provider-registry.server");
  return resolveTempEmailProvider();
}

export const getTempEmailStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({
      context,
    }): Promise<
      TempEmailResult<{
        provider: string;
        inbox: TempInbox | null;
        ownerId: string;
        domains: string[];
      }>
    > =>
      run(context, async (p) => ({
        provider: p.id,
        inbox: null,
        ownerId: context.userId,
        domains: (await p.domains?.()) ?? [],
      })),
  );

export const createTempInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        username: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9._-]{1,64}$/)
          .optional(),
        domain: z.string().trim().toLowerCase().max(253).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }): Promise<TempEmailResult<TempInbox>> =>
    run(context, (p) =>
      p.createInbox({
        ...(data.username ? { username: data.username } : {}),
        ...(data.domain ? { domain: data.domain } : {}),
      }),
    ),
  );

export const listTempMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ address }).parse(d))
  .handler(async ({ context, data }): Promise<TempEmailResult<TempMessageSummary[]>> =>
    run(context, (p) => p.listMessages(data.address)),
  );

export const getTempMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ address, id: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ context, data }): Promise<TempEmailResult<TempMessageFull>> =>
    run(context, (p) => p.getMessage(data.address, data.id)),
  );

export const closeTempInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ address }).parse(d))
  .handler(async ({ context, data }): Promise<TempEmailResult<null>> =>
    run(context, async (p) => {
      await p.closeInbox(data.address);
      return null;
    }),
  );

// Separate public functions: the old Admin interface never loses authorization.
// Cookie sealing is purpose-separated from the existing credential key.
async function publicMailbox<T>(
  secret: string | undefined,
  fn: (
    p: NonNullable<Awaited<ReturnType<typeof load>>>,
    session: Awaited<
      ReturnType<typeof import("@/lib/temp-email/visitor-session.server").visitorMailboxSession>
    >,
  ) => Promise<T>,
): Promise<TempEmailResult<T>> {
  if (!publicTempEmailEnabled)
    return { ok: false, code: "forbidden", message: TEMP_EMAIL_MESSAGES.forbidden };
  try {
    const { visitorMailboxSession } = await import("@/lib/temp-email/visitor-session.server");
    if (!secret) throw new TempEmailError("not_configured", TEMP_EMAIL_MESSAGES.not_configured);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`mailhihi-visitor-session:v1:${secret}`),
    );
    const password = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const session = await visitorMailboxSession(password);
    const provider = await load();
    if (!provider || provider.id !== "mailhihi")
      throw new TempEmailError("not_configured", TEMP_EMAIL_MESSAGES.not_configured);
    return { ok: true, value: await fn(provider, session) };
  } catch (error) {
    if (error instanceof TempEmailError)
      return {
        ok: false,
        code: error.code,
        message: error.message,
        retryAfterSec: error.retryAfterSec,
      };
    return { ok: false, code: "provider_error", message: TEMP_EMAIL_MESSAGES.provider_error };
  }
}

export const getPublicTempEmailStatus = createServerFn({ method: "GET" }).handler(async () =>
  publicMailbox(process.env["TEMP_EMAIL_CREDENTIALS_KEY_V1"], async (p, session) => ({
    provider: p.id,
    inbox: session.data.address ? { address: session.data.address, expiresAt: null } : null,
    ownerId: "visitor",
    domains: (await p.domains?.()) ?? [],
  })),
);

export const createPublicTempInbox = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        username: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9._-]{1,64}$/)
          .optional(),
        domain: z.string().trim().toLowerCase().max(253).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data }) =>
    publicMailbox(process.env["TEMP_EMAIL_CREDENTIALS_KEY_V1"], async (p, session) => {
      const inbox = await p.createInbox({
        ...(data.username ? { username: data.username } : {}),
        ...(data.domain ? { domain: data.domain } : {}),
      });
      await session.update({ address: inbox.address });
      return inbox;
    }),
  );

export const listPublicTempMessages = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ address }).parse(d))
  .handler(async ({ data }) =>
    publicMailbox(process.env["TEMP_EMAIL_CREDENTIALS_KEY_V1"], (p, session) => {
      if (!ownsTemporaryAddress(session.data.address, data.address))
        throw new TempEmailError("forbidden", TEMP_EMAIL_MESSAGES.forbidden);
      return p.listMessages(data.address);
    }),
  );

export const getPublicTempMessage = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ address, id: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) =>
    publicMailbox(process.env["TEMP_EMAIL_CREDENTIALS_KEY_V1"], (p, session) => {
      if (!ownsTemporaryAddress(session.data.address, data.address))
        throw new TempEmailError("forbidden", TEMP_EMAIL_MESSAGES.forbidden);
      return p.getMessage(data.address, data.id);
    }),
  );

export const closePublicTempInbox = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ address }).parse(d))
  .handler(async ({ data }) =>
    publicMailbox(process.env["TEMP_EMAIL_CREDENTIALS_KEY_V1"], async (_p, session) => {
      if (!ownsTemporaryAddress(session.data.address, data.address))
        throw new TempEmailError("forbidden", TEMP_EMAIL_MESSAGES.forbidden);
      await session.update({ address: null });
      return null;
    }),
  );
