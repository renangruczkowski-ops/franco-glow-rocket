import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requestIp } from "@/lib/request-ip";
import { admin } from "@/lib/admin-records.functions";

/** Cliente: pode recarregar a carteira? */
export const getWalletTopupAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { walletTopupAllowed } = await import("@/lib/wallet-topup-access.server");
    return {
      allowed: await walletTopupAllowed(supabaseAdmin as unknown as SupabaseClient, context.userId),
    };
  });

/** Admin: quem já recarregou (livre) e quem foi liberado pelo atendimento. */
export const listWalletTopupAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "finance:write");
    const [{ data: paid }, { data: unlocked }] = await Promise.all([
      db.from("wallet_topups").select("user_id").eq("status", "confirmed"),
      db.from("wallet_topup_unlocks").select("user_id"),
    ]);
    return {
      history: [...new Set((paid ?? []).map((r: { user_id: string }) => r.user_id))],
      unlocked: (unlocked ?? []).map((r: { user_id: string }) => r.user_id),
    };
  });

/** Admin/atendimento: libera (ou retira a liberação) da primeira recarga de um cliente. */
export const setWalletTopupUnlock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ userId: z.string().uuid(), unlocked: z.boolean() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const { error } = data.unlocked
      ? await db.from("wallet_topup_unlocks").upsert(
          {
            user_id: data.userId,
            unlocked_by: context.userId,
            reason: "Liberado pelo atendimento",
          },
          { onConflict: "user_id" },
        )
      : await db.from("wallet_topup_unlocks").delete().eq("user_id", data.userId);
    if (error) throw new Error("Não foi possível salvar a liberação.");
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: data.unlocked ? "wallet.topup.unlock" : "wallet.topup.lock",
      entity_type: "profile",
      entity_id: data.userId,
      before_data: null,
      after_data: { unlocked: data.unlocked },
      reason: null,
    });
    return { ok: true };
  });
