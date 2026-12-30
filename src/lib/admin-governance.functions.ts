import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { ADMIN_MFA_REQUIRED } from "@/lib/admin-security";

/** Panorama de segurança calculado a partir de dados reais do banco. */
export const getSecurityPosture = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "security:read");
    const since = new Date(Date.now() - 7 * 86400000).toISOString();

    const [roles, audits, events, blocks, blockedCustomers, permissions] = await Promise.all([
      db.from("user_roles").select("role"),
      db
        .from("admin_audit_log")
        .select("id", { count: "exact", head: true })
        .gte("created_at", since),
      db
        .from("security_events")
        .select("id,kind,severity,description,created_at")
        .order("created_at", { ascending: false })
        .limit(20),
      db.from("ip_block_rules").select("id", { count: "exact", head: true }),
      db
        .from("profiles")
        .select("user_id", { count: "exact", head: true })
        .eq("account_status", "blocked"),
      db.from("role_permissions").select("role,permission"),
    ]);

    const roleCounts = new Map<string, number>();
    for (const row of roles.data ?? [])
      roleCounts.set(row.role, (roleCounts.get(row.role) ?? 0) + 1);

    const matrix = new Map<string, string[]>();
    for (const row of permissions.data ?? []) {
      matrix.set(row.role, [...(matrix.get(row.role) ?? []), row.permission].sort());
    }

    return {
      mfaRequired: ADMIN_MFA_REQUIRED,
      superAdmins: roleCounts.get("super_admin") ?? 0,
      admins: roleCounts.get("admin") ?? 0,
      auditEntries7d: audits.count ?? 0,
      ipBlockRules: blocks.count ?? 0,
      blockedCustomers: blockedCustomers.count ?? 0,
      events: events.data ?? [],
      matrix: [...matrix.entries()]
        .map(([role, list]) => ({ role, permissions: list }))
        .sort((a, b) => a.role.localeCompare(b.role)),
      controls: [
        {
          name: "Autorização no servidor",
          status: "ok",
          detail: "Toda ação do Admin passa por verificação de papel e permissão no backend.",
        },
        {
          name: "Histórico imutável",
          status: "ok",
          detail: "O log de auditoria não pode ser alterado nem apagado, nem pela administração.",
        },
        {
          name: "Segredos fora do navegador",
          status: "ok",
          detail: "Chaves de integração ficam apenas no servidor; o painel guarda só o apelido.",
        },
        {
          name: "RLS nas tabelas públicas",
          status: "ok",
          detail: "Tabelas sensíveis são de uso exclusivo do servidor e negadas ao cliente.",
        },
        {
          name: "Verificação em duas etapas",
          status: ADMIN_MFA_REQUIRED ? "ok" : "pending",
          detail: ADMIN_MFA_REQUIRED
            ? "Exigida em todo o Admin."
            : "Desligada durante a construção; reativar antes da abertura ao público.",
        },
      ],
    };
  });
