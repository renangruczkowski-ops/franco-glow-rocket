import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { digitsOnly, isValidCnpj, isValidCpf } from "@/lib/br-documents";

export const getMyIdentity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { loadIdentityState } = await import("@/lib/identity.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return loadIdentityState(supabaseAdmin as never, context.userId);
  });

const input = z
  .object({
    personType: z.enum(["pf", "pj"]),
    cpf: z.string().trim().max(20).optional(),
    companyName: z.string().trim().min(2).max(160).optional(),
    cnpj: z.string().trim().max(20).optional(),
    repName: z.string().trim().min(3).max(120).optional(),
    repCpf: z.string().trim().max(20).optional(),
    declaration: z.boolean().optional(),
  })
  .strict();

export const saveMyIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { loadIdentityState } = await import("@/lib/identity.server");
    const uid = context.userId;
    const [{ data: profile }, { data: current }] = await Promise.all([
      db.from("profiles").select("cpf").eq("user_id", uid).maybeSingle(),
      db
        .from("customer_identity" as never)
        .select("person_type,company_name,cnpj,rep_name,rep_cpf")
        .eq("user_id", uid)
        .maybeSingle() as never as Promise<{
        data: {
          person_type: string;
          company_name: string | null;
          cnpj: string | null;
          rep_name: string | null;
          rep_cpf: string | null;
        } | null;
      }>,
    ]);
    // Conta já cadastrada como empresa não volta a pessoa física por aqui (evita trocar o titular silenciosamente).
    if (current?.person_type === "pj" && data.personType === "pf")
      throw new Error("Esta conta está cadastrada como pessoa jurídica.");
    const changes: string[] = [];
    if (data.personType === "pf") {
      if (profile?.cpf) return loadIdentityState(db as never, uid); // não pede o mesmo documento de novo
      const cpf = digitsOnly(data.cpf ?? "");
      if (!isValidCpf(cpf)) throw new Error("Informe um CPF válido.");
      const { error } = await db.from("profiles").update({ cpf }).eq("user_id", uid);
      if (error)
        throw new Error(
          error.code === "23505"
            ? "Este CPF já está vinculado a outra conta."
            : "Não foi possível salvar.",
        );
      changes.push("cpf");
    } else {
      const cnpj = current?.cnpj ?? digitsOnly(data.cnpj ?? "");
      const company = current?.company_name ?? data.companyName ?? "";
      const repCpf = digitsOnly(data.repCpf ?? "");
      if (!isValidCnpj(cnpj)) throw new Error("Informe um CNPJ válido.");
      if (company.length < 2) throw new Error("Informe a razão social.");
      if (!data.repName) throw new Error("Informe o nome do representante.");
      if (!isValidCpf(repCpf)) throw new Error("Informe um CPF do representante válido.");
      if (!data.declaration) throw new Error("Confirme a declaração de representação.");
      if (!current?.cnpj) changes.push("cnpj");
      if (current?.rep_name !== data.repName) changes.push("rep_name");
      if (current?.rep_cpf !== repCpf) changes.push("rep_cpf");
      const now = new Date().toISOString();
      const row = {
        user_id: uid,
        person_type: "pj",
        company_name: company,
        cnpj,
        rep_name: data.repName,
        rep_cpf: repCpf,
        rep_declared_at: now,
        confirmed_at: now,
      };
      const { error } = await (db
        .from("customer_identity" as never)
        .upsert(row as never, { onConflict: "user_id" }) as never as Promise<{
        error: { code?: string } | null;
      }>);
      if (error)
        throw new Error(
          error.code === "23505"
            ? "Este CNPJ já está vinculado a outra conta."
            : "Não foi possível salvar.",
        );
    }
    if (changes.length) {
      // Auditoria sem documentos completos: só quais campos mudaram.
      await db.from("admin_audit_log").insert({
        actor_user_id: uid,
        action: "customer.identity_update",
        entity_type: "customer_identity",
        entity_id: uid,
        reason: "Atualização pelo cliente",
        before_data: { had_rep: Boolean(current?.rep_cpf) } as never,
        after_data: { changed: changes, person_type: data.personType } as never,
      });
    }
    return loadIdentityState(db as never, uid);
  });
