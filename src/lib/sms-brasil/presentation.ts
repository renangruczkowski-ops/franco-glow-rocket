import { z } from "zod";
import { statusLabels, type SmsStatus } from "./domain";

export const historyInput = z
  .object({
    page: z.number().int().min(0).max(10000).default(0),
    search: z.string().trim().max(100).default(""),
    status: z
      .enum(["all", ...(Object.keys(statusLabels) as [SmsStatus, ...SmsStatus[]])])
      .default("all"),
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(validDate)
      .optional(),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(validDate)
      .optional(),
  })
  .strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to, "Período inválido.");
function validDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export const HISTORY_PAGE_SIZE = 20;
export function searchPattern(value: string) {
  // PostgREST filter syntax is not accepted as user-supplied operators.
  return value
    .replace(/[^\p{L}\p{N} +_-]/gu, "")
    .replace(/[_%]/g, "")
    .trim();
}
export type ReportActivation = {
  id: string;
  user_id: string;
  service_code: string;
  service_name: string;
  status: string;
  price_cents: number;
  created_at: string;
};
export type ReportFinance = {
  activation_id: string;
  ledger_id: string | null;
  cost_cents: number | null;
};
export function smsReport(rows: ReportActivation[], finances: ReportFinance[]) {
  const byId = new Map<string, ReportFinance[]>();
  for (const f of finances) byId.set(f.activation_id, [...(byId.get(f.activation_id) ?? []), f]);
  const paid = rows.filter((a) => byId.get(a.id)?.some((f) => f.ledger_id));
  const invalid = paid.some((a) => {
    const references = byId.get(a.id)?.filter((f) => f.ledger_id) ?? [];
    return (
      references.length !== 1 ||
      references.some(
        (f) =>
          f.cost_cents === null || !Number.isSafeInteger(f.cost_cents) || (f.cost_cents ?? -1) < 0,
      )
    );
  });
  const revenue = paid.reduce((sum, a) => sum + a.price_cents, 0);
  const cost = invalid
    ? null
    : paid.reduce((sum, a) => sum + (byId.get(a.id)?.find((f) => f.ledger_id)?.cost_cents ?? 0), 0);
  const group = (key: (a: ReportActivation) => string) => {
    const buckets = new Map<string, { label: string; count: number; revenueCents: number }>();
    for (const a of paid) {
      const label = key(a);
      const b = buckets.get(label) ?? { label, count: 0, revenueCents: 0 };
      b.count++;
      b.revenueCents += a.price_cents;
      buckets.set(label, b);
    }
    return [...buckets.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  };
  return {
    paid,
    revenue,
    cost,
    margin: cost === null ? null : revenue - cost,
    buyers: new Set(paid.map((a) => a.user_id)).size,
    daily: group((a) => a.created_at.slice(0, 10)),
    monthly: group((a) => a.created_at.slice(0, 7)),
    services: group((a) => `${a.service_name} (${a.service_code})`),
  };
}
export function csvCell(value: unknown) {
  // eslint-disable-next-line no-control-regex -- neutraliza formulas em CSV, inclusive apos caracteres de controle
  const text = String(value).replace(/^[\s\u0000-\u001f]*[=+@-]/, "'$&");
  return `"${text.replace(/"/g, '""')}"`;
}
export function activationCsv(rows: ReportActivation[]) {
  return (
    "\ufeff" +
    [
      "ativacao;servico;estado;data;preco_brl",
      ...rows.map((a) =>
        [
          a.id,
          a.service_name,
          statusLabels[a.status as SmsStatus] ?? a.status,
          a.created_at,
          (a.price_cents / 100).toFixed(2),
        ]
          .map(csvCell)
          .join(";"),
      ),
    ].join("\r\n")
  );
}
export function deadline(
  expiresAt: string | null,
  createdAt: string,
  now: number,
  status: SmsStatus,
) {
  if (!expiresAt || !["preparing", "awaiting"].includes(status)) return null;
  const end = Date.parse(expiresAt);
  const start = Date.parse(createdAt);
  if (!Number.isFinite(end) || !Number.isFinite(start) || end <= start) return null;
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  return {
    seconds,
    label: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
    progress: Math.max(0, Math.min(100, ((end - now) / (end - start)) * 100)),
    near: seconds > 0 && seconds <= 60,
  };
}
