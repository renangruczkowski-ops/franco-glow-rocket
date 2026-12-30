/**
 * Dados do responsável pela conta (PF/PJ). Somente servidor.
 * Validar dígitos de CPF/CNPJ NÃO comprova identidade: o estado máximo é "Dados informados e validados".
 */
import { isValidCnpj, isValidCpf } from "@/lib/br-documents";

export const IDENTITY_REQUIRED = "IDENTITY_REQUIRED";

export type IdentityState = {
  personType: "pf" | "pj";
  status: "pending" | "data_validated";
  missing: string[];
  companyName: string | null;
  cnpjMasked: string | null;
  repName: string | null;
  repCpfMasked: string | null;
  cpfMasked: string | null;
  hasCnpj: boolean;
};

const maskDigits = (d: string | null | undefined, keepStart: number, keepEnd: number) =>
  d
    ? `${"*".repeat(Math.max(0, keepStart))}${d.slice(keepStart, d.length - keepEnd)}${"*".repeat(keepEnd)}`
    : null;
export const maskCpfDigits = (d?: string | null) =>
  d && d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : null;
export const maskCnpjDigits = (d?: string | null) =>
  d && d.length === 14
    ? `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`
    : maskDigits(d, 0, 0);

type Row = {
  person_type: string;
  company_name: string | null;
  cnpj: string | null;
  rep_name: string | null;
  rep_cpf: string | null;
  rep_declared_at: string | null;
  confirmed_at: string | null;
} | null;

export function computeIdentityState(profileCpf: string | null, row: Row): IdentityState {
  const personType = row?.person_type === "pj" ? "pj" : "pf";
  const missing: string[] = [];
  if (personType === "pf") {
    if (!profileCpf || !isValidCpf(profileCpf)) missing.push("cpf");
  } else {
    if (!row?.company_name) missing.push("company_name");
    if (!row?.cnpj || !isValidCnpj(row.cnpj)) missing.push("cnpj");
    if (!row?.rep_name) missing.push("rep_name");
    if (!row?.rep_cpf || !isValidCpf(row.rep_cpf)) missing.push("rep_cpf");
    if (!row?.rep_declared_at) missing.push("declaration");
    if (!row?.confirmed_at) missing.push("confirmation");
  }
  return {
    personType,
    status: missing.length ? "pending" : "data_validated",
    missing,
    companyName: row?.company_name ?? null,
    cnpjMasked: maskCnpjDigits(row?.cnpj),
    hasCnpj: Boolean(row?.cnpj),
    repName: row?.rep_name ?? null,
    repCpfMasked: maskCpfDigits(row?.rep_cpf),
    cpfMasked: maskCpfDigits(profileCpf),
  };
}

type Db = { from: (t: string) => any };

export async function loadIdentityState(db: Db, userId: string) {
  const [{ data: profile }, { data: row }] = await Promise.all([
    db.from("profiles").select("cpf").eq("user_id", userId).maybeSingle(),
    db
      .from("customer_identity")
      .select("person_type,company_name,cnpj,rep_name,rep_cpf,rep_declared_at,confirmed_at")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  return computeIdentityState(profile?.cpf ?? null, row ?? null);
}

/** Bloqueia compra/recarga de produção quando faltam os dados do responsável. Chamado no servidor. */
export async function assertPurchaseIdentity(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (process.env["FRANCO_REQUIRE_VERIFIED_PHONE"] === "true") {
    const { verifiedPhone } = await import("./signup-security");
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (error || !data.user || !data.user.email_confirmed_at || !verifiedPhone(data.user)) {
      throw new Error("IDENTITY_REQUIRED: Confirme o e-mail e celular antes de comprar.");
    }
  }
  const state = await loadIdentityState(supabaseAdmin as never, userId);
  if (state.status !== "data_validated") {
    throw new Error(
      `${IDENTITY_REQUIRED}: Antes de comprar ou adicionar saldo, confirme os dados do responsável pela conta.`,
    );
  }
}
