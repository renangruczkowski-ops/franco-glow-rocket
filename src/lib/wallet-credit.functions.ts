import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-records.functions";
import { requestIp } from "@/lib/request-ip";

/**
 * Fluxo de crédito de saldo REAL (produção):
 * 1) comprovante privado → 2) conferência do recebimento → 3) código individual pelo canal verificado
 * do admin (autorização de uso único vinculada a admin/cliente/valor/ambiente/comprovante) → 4) crédito atômico.
 * Enquanto o canal de código não estiver integrado e testado, a etapa 3 é recusada e o banco mantém
 * REAL_CREDIT_DISABLED na etapa 4.
 */
const MAX_BYTES = 5 * 1024 * 1024;
const MIME = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" } as const;

const FRIENDLY: Record<string, string> = {
  REQUEST_NOT_FOUND: "Solicitação não encontrada.",
  NOT_REQUEST_OWNER: "Somente o administrador que abriu a solicitação pode continuar.",
  INVALID_STATE: "A solicitação não está na etapa correta.",
  NOTE_REQUIRED: "Descreva a conferência do pagamento (mínimo de 8 caracteres).",
  ALREADY_CREDITED: "Este crédito já foi lançado.",
  NOT_AUTHORIZED: "Autorização ausente ou já utilizada.",
  CODE_EXPIRED: "Código expirado. Solicite um novo.",
  TOO_MANY_ATTEMPTS: "Muitas tentativas. Solicite um novo código.",
  BINDING_MISMATCH: "Os dados da operação mudaram; a autorização foi invalidada.",
  REAL_CREDIT_DISABLED:
    "Crédito de saldo real ainda bloqueado: o envio do código não foi integrado e testado.",
  wallet_credit_requests_receipt_uniq: "Este comprovante já foi usado em outra solicitação.",
  wallet_credit_requests_payment_ref_uniq:
    "Esta referência de pagamento já foi usada em outra solicitação.",
  RESEND_TOO_SOON: "Aguarde 60 segundos para reenviar o código.",
  TOO_MANY_SENDS: "Limite de reenvios atingido. Cancele e abra uma nova solicitação.",
};
const friendly = (msg: string) =>
  FRIENDLY[Object.keys(FRIENDLY).find((k) => msg.includes(k)) ?? ""] ??
  "Não foi possível concluir a operação.";

/** Confere a assinatura real do arquivo, não só o tipo declarado. */
function sniffOk(b: Uint8Array, mime: string) {
  if (mime === "application/pdf")
    return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
  if (mime === "image/png") return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

/** Canais de código realmente integrados. Nenhum está ativo até a integração ser feita e testada. */
function configuredChannels(): Array<"email" | "whatsapp"> {
  return [];
}
function maskEmail(e: string) {
  const [u, d] = e.split("@");
  return `${(u ?? "").slice(0, 2)}***@${d ?? ""}`;
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const createCreditRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        amountCents: z.number().int().min(1).max(100000000),
        reason: z.string().trim().min(8).max(300),
        paymentReference: z.string().trim().min(4).max(120),
        receiptBase64: z
          .string()
          .min(10)
          .max(Math.ceil(MAX_BYTES * 1.4)),
        receiptMime: z.enum(["application/pdf", "image/png", "image/jpeg"]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const bytes = new Uint8Array(Uint8Array.from(atob(data.receiptBase64), (c) => c.charCodeAt(0)));
    if (bytes.byteLength > MAX_BYTES) throw new Error("Comprovante maior que 5 MB.");
    if (!sniffOk(bytes, data.receiptMime))
      throw new Error("Arquivo inválido: envie um PDF, JPG ou PNG verdadeiro.");
    const { data: target } = await db
      .from("profiles")
      .select("user_id")
      .eq("user_id", data.userId)
      .maybeSingle();
    if (!target) throw new Error("Cliente não encontrado.");
    const hash = await sha256Hex(bytes);
    const id = crypto.randomUUID();
    const path = `${data.userId}/${id}.${MIME[data.receiptMime]}`;
    const up = await db.storage
      .from("wallet-receipts")
      .upload(path, bytes, { contentType: data.receiptMime, upsert: false });
    if (up.error) throw new Error("Não foi possível guardar o comprovante.");
    const { error } = await db.from("wallet_credit_requests").insert({
      id,
      actor_id: context.userId,
      target_user_id: data.userId,
      amount_cents: data.amountCents,
      reason: data.reason,
      receipt_path: path,
      receipt_sha256: hash,
      payment_reference: data.paymentReference,
    } as never);
    if (error) {
      await db.storage.from("wallet-receipts").remove([path]);
      throw new Error(friendly(error.message));
    }
    await db.from("admin_audit_log").insert({
      actor_user_id: context.userId,
      action: "wallet.credit_request.create",
      entity_type: "wallet_credit_request",
      entity_id: id,
      reason: data.reason,
      ip: await requestIp(),
      after_data: {
        target_user_id: data.userId,
        amount_cents: data.amountCents,
        receipt_sha256: hash,
      },
    } as never);
    return { id };
  });

export const verifyCreditPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ requestId: z.string().uuid(), note: z.string().trim().min(8).max(300) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const { error } = await db.rpc(
      "wallet_credit_verify_payment_service" as never,
      { p_request: data.requestId, p_actor: context.userId, p_note: data.note } as never,
    );
    if (error) throw new Error(friendly(error.message));
    return { ok: true };
  });

export const requestCreditCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ requestId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    // Nenhum canal (e-mail/WhatsApp) integrado: recusa sem simular envio nem gerar código.
    await db.from("security_events").insert({
      user_id: context.userId,
      kind: "wallet.credit_code",
      severity: "warning",
      ip: await requestIp(),
      description: "Código de crédito real recusado — canal de envio não configurado",
      metadata: { outcome: "refused", reason: "channel_unavailable", request_id: data.requestId },
    } as never);
    throw new Error(
      "Envio do código indisponível: o canal de e-mail ou WhatsApp ainda não foi integrado.",
    );
  });

export const executeCreditRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ requestId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const codeHash = await sha256Hex(
      new Uint8Array(new TextEncoder().encode(`${data.requestId}:${data.code}`)),
    );
    const { data: before } = await db
      .from("wallet_credit_requests")
      .select("target_user_id,amount_cents,receipt_path,status")
      .eq("id", data.requestId)
      .maybeSingle();
    const { data: entry, error } = await db.rpc(
      "wallet_credit_execute_service" as never,
      { p_request: data.requestId, p_actor: context.userId, p_code_hash: codeHash } as never,
    );
    if (error) throw new Error(friendly(error.message));
    if (!entry) throw new Error("Código inválido.");
    if (before)
      await db.from("admin_audit_log").insert({
        actor_user_id: context.userId,
        action: "wallet.credit_request.credited",
        entity_type: "wallet_credit_request",
        entity_id: data.requestId,
        reason: "Crédito real confirmado",
        ip: await requestIp(),
        after_data: {
          target_user_id: before.target_user_id,
          amount_cents: before.amount_cents,
          environment: "production",
          receipt_ref: before.receipt_path,
          ledger_entry_id: String(entry),
        },
      } as never);
    return { entryId: String(entry) };
  });

export const listCreditRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "finance:read");
    const { data } = await db
      .from("wallet_credit_requests")
      .select(
        "id,target_user_id,amount_cents,reason,status,payment_verified_at,created_at,ledger_entry_id",
      )
      .order("created_at", { ascending: false })
      .limit(50);
    return (data ?? []) as Array<{
      id: string;
      target_user_id: string;
      amount_cents: number;
      reason: string;
      status: string;
      payment_verified_at: string | null;
      created_at: string;
      ledger_entry_id: string | null;
    }>;
  });

export const getRealCreditContext = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ userId: z.string().uuid(), amountCents: z.number().int().min(0).max(100000000) })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:read");
    const [{ data: me }, { data: customer }, { data: last }] = await Promise.all([
      db.auth.admin.getUserById(context.userId),
      db.from("profiles").select("username,email").eq("user_id", data.userId).maybeSingle(),
      db
        .from("wallet_ledger")
        .select("real_balance_after_cents")
        .eq("user_id", data.userId)
        .eq("environment", "production")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const email = me?.user?.email_confirmed_at ? (me.user.email ?? null) : null;
    const current = Number(last?.real_balance_after_cents ?? 0);
    const channels = configuredChannels();
    return {
      adminLabel: email ? maskEmail(email) : "Administrador sem e-mail verificado",
      customerLabel: customer ? `${customer.username} — ${customer.email}` : "—",
      currentCents: current,
      predictedCents: current + data.amountCents,
      channel: channels[0] ?? null,
      destinationMasked: channels[0] === "email" && email ? maskEmail(email) : null,
      channelPendingReason: channels.length
        ? null
        : "Envio de código por e-mail ou WhatsApp ainda não integrado.",
    };
  });

export const cancelCreditRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ requestId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "finance:write");
    const { error } = await db.rpc(
      "wallet_credit_cancel_service" as never,
      { p_request: data.requestId, p_actor: context.userId } as never,
    );
    if (error) throw new Error(friendly(error.message));
    return { ok: true };
  });
