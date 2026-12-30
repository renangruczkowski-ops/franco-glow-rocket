import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";

type Ctx = { userId: string; claims: Record<string, unknown> };

/** Admin e Super Admin (ou papéis com content:write) — validado no servidor. */
export async function requireContentAdmin(context: Ctx) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const aal =
    typeof context.claims["aal"] === "string" ? (context.claims["aal"] as string) : "aal1";
  if (ADMIN_MFA_REQUIRED && aal !== "aal2")
    throw new Error("Verificação em duas etapas obrigatória para esta ação.");
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  if (error) throw new Error("Não foi possível validar o acesso administrativo.");
  const roles = (roleRows ?? []).map((r) => r.role);
  if (roles.length === 0) throw new Error("Acesso restrito.");
  if (!roles.includes("super_admin")) {
    const { data: perms } = await supabaseAdmin
      .from("role_permissions")
      .select("permission")
      .in("role", roles);
    if (!(perms ?? []).some((p) => p.permission === "content:write"))
      throw new Error("Você não tem permissão para esta ação.");
  }
  return supabaseAdmin;
}

export const listSectionVisibility = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await requireContentAdmin(context);
    const { data, error } = await db.from("section_visibility").select("*").order("sort_order");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const setSectionVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ key: z.string().min(2).max(80), visible: z.boolean() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { data: before, error: readError } = await db
      .from("section_visibility")
      .select("*")
      .eq("key", data.key)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!before) throw new Error("Seção desconhecida.");
    if (before.visible === data.visible) return { ok: true, unchanged: true };
    const { data: after, error } = await db
      .from("section_visibility")
      .update({ visible: data.visible, updated_by: context.userId })
      .eq("key", data.key)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    // Harmoniza com o "Menu do cliente": o mesmo item não fica com dois estados diferentes.
    if (before.route && data.key.startsWith("dashboard.")) {
      await db
        .from("customer_menu_items")
        .update({ active: data.visible })
        .eq("route", before.route);
    }
    // A vitrine Proxy e "Minhas proxies" formam uma única área para o cliente.
    if (data.key === "proxy") {
      await db
        .from("section_visibility")
        .update({ visible: data.visible, updated_by: context.userId })
        .eq("key", "dashboard.proxy");
      await db
        .from("customer_menu_items")
        .update({ active: data.visible })
        .eq("route", "/dashboard/proxy");
    }
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "section_visibility.update",
      entity_type: "section_visibility",
      entity_id: data.key,
      before_data: before,
      after_data: after,
      reason: data.visible ? "Seção exibida para clientes" : "Seção ocultada para clientes",
    });
    return { ok: true, unchanged: false };
  });

/** Reordena seções de um mesmo grupo (lista completa de chaves na nova ordem), com auditoria. */
export const setSectionOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ keys: z.array(z.string().min(2).max(80)).min(1).max(100) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { data: rows, error } = await db
      .from("section_visibility")
      .select("key,sort_order")
      .in("key", data.keys);
    if (error) throw new Error(error.message);
    if ((rows ?? []).length !== new Set(data.keys).size)
      throw new Error("Seção desconhecida na nova ordem.");
    // Reaproveita os valores de ordem já usados pelo grupo: só a posição relativa muda.
    const slots = (rows ?? []).map((r) => r.sort_order).sort((a, b) => a - b);
    for (let i = 0; i < data.keys.length; i++) {
      const { error: e } = await db
        .from("section_visibility")
        .update({ sort_order: slots[i]!, updated_by: context.userId })
        .eq("key", data.keys[i]!);
      if (e) throw new Error(e.message);
    }
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "section_visibility.reorder",
      entity_type: "section_visibility",
      entity_id: null,
      before_data: rows as never,
      after_data: { keys: data.keys } as never,
      reason: "Ordem das seções alterada",
    });
    return { ok: true };
  });
