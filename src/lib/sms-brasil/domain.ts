import { z } from "zod";

export const SMS_PRICE_CENTS = 100;
export const BRAZIL_COUNTRY = "73";
export const serviceCode = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/);
export const activationId = z.string().uuid();
export const statusLabels = {
  preparing: "Preparando",
  awaiting: "Aguardando SMS",
  received: "Código recebido",
  finished: "Finalizado",
  cancelled: "Cancelado",
  expired: "Expirado",
  review: "Em revisão",
  failed: "Erro",
} as const;
export type SmsStatus = keyof typeof statusLabels;
export type SmsService = {
  code: string;
  name: string;
  available: number;
  priceCents: number;
  updatedAt: string;
  popular: boolean;
};
export type SmsActivation = {
  id: string;
  service_code: string;
  service_name: string;
  phone: string | null;
  sms_code: string | null;
  status: SmsStatus;
  price_cents: number;
  created_at: string;
  received_at: string | null;
  expires_at: string | null;
  environment: "production" | "sandbox";
};
export const purchaseInput = z
  .object({
    service: serviceCode,
    idempotencyKey: z.string().uuid(),
    confirmed: z.literal(true),
    permittedUse: z.literal(true),
  })
  .strict();
export const settingsInput = z
  .object({
    maxCostUsd: z.number().finite().positive().max(100).nullable(),
    usdBrl: z.number().finite().positive().max(100).nullable(),
    minimumMarginCents: z.number().int().min(0).max(99),
    allowedServices: z.array(serviceCode).max(100),
    reason: z.string().trim().min(5).max(300),
  })
  .strict();
export const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function quote(costUsd: number, usdBrl: number, maxCostUsd: number, minimumMarginCents = 0) {
  if (
    ![costUsd, usdBrl, maxCostUsd].every((n) => Number.isFinite(n) && n > 0) ||
    !Number.isInteger(minimumMarginCents) ||
    minimumMarginCents < 0
  )
    throw new Error("Cotação ou custo inválido.");
  const costCents = Math.ceil(costUsd * usdBrl * 100);
  return {
    costCents,
    marginCents: SMS_PRICE_CENTS - costCents,
    allowed: costUsd <= maxCostUsd && costCents + minimumMarginCents < SMS_PRICE_CENTS,
  };
}

export function parseNumber(raw: string) {
  const match = /^ACCESS_NUMBER:([0-9]{1,30}):(55[0-9]{10,11})$/.exec(raw.trim());
  if (!match?.[1] || !match[2])
    throw new Error("Resposta de aquisição inválida; exige revisão, nunca nova compra automática.");
  return { providerId: match[1], phone: `+${match[2]}` };
}
export function parseStatus(raw: string): { status: SmsStatus; code: string | null } {
  const value = raw.trim();
  if (
    ["STATUS_WAIT_CODE", "STATUS_WAIT_RESEND"].includes(value) ||
    /^STATUS_WAIT_RETRY:[^\r\n]{1,100}$/.test(value)
  )
    return { status: "awaiting", code: null };
  if (value === "STATUS_CANCEL") return { status: "cancelled", code: null };
  const code = /^STATUS_OK:([^\r\n]{1,100})$/.exec(value)?.[1];
  if (code) return { status: "received", code };
  throw new Error("Estado do fornecedor não reconhecido.");
}
export function parseBalance(raw: string) {
  const value = /^ACCESS_BALANCE:([0-9]+(?:\.[0-9]{1,8})?)$/.exec(raw.trim())?.[1];
  if (!value || !Number.isFinite(Number(value)))
    throw new Error("Saldo do fornecedor indisponível.");
  return Number(value);
}
// Unknown provider shapes fail closed. These adapters require authenticated live validation before sale.
export function parseServices(raw: unknown): Array<{ code: string; name: string }> {
  const container = z
    .union([z.array(z.unknown()), z.object({ services: z.array(z.unknown()) })])
    .parse(raw);
  const rows = Array.isArray(container) ? container : container.services;
  const schema = z.object({ code: serviceCode, name: z.string().trim().min(1).max(100) });
  const result = rows.map((row) => schema.parse(row));
  if (new Set(result.map((r) => r.code)).size !== result.length)
    throw new Error("Catálogo duplicado.");
  return result;
}
export function parsePrices(raw: unknown) {
  const row = z.object({
    cost: z.number().finite().positive(),
    count: z.number().int().nonnegative(),
  });
  return z.record(z.record(row)).parse(raw)[BRAZIL_COUNTRY] ?? {};
}
export function canPoll(status: SmsStatus) {
  return status === "awaiting" || status === "received";
}
export function safeTransition(from: SmsStatus, to: SmsStatus) {
  if (from === to) return from;
  if (!canPoll(from)) throw new Error("Ativação encerrada.");
  if (from === "received" && to === "awaiting") return from;
  if (from === "received" && to === "cancelled") return "review";
  return to;
}
