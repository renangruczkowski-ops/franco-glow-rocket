import { deliveryUnits } from "./delivery-content";

export type ReplacedReason = "expired" | "error";
export type ExpiredUnit = {
  id: string;
  name: string;
  status: "expired";
  reason: ReplacedReason;
  label: string;
  value: string;
  replacedBy: number | null;
};
export type PresentedUnit = {
  index: number;
  value: string;
  status: "replacement" | "original";
  replaces: { id: string; name: string } | null;
};

/** Public BM identity of a delivered line (ID and name only; links never leave this helper). */
export function unitIdentity(value: string): { id: string | null; name: string | null } {
  const parts = value.split(/\t| \| /).map((p) => p.trim());
  const id = parts[0] && /^\d{6,20}$/.test(parts[0]) ? parts[0] : null;
  const rawName = parts[1] ?? "";
  const name =
    rawName && !/https?:|token=/i.test(rawName) && !/^troca\s*\/\s*reposi/i.test(rawName)
      ? rawName
      : null;
  return { id, name };
}

/** Full BM ID, or the legacy spreadsheet-truncated form (e.g. "1,00943E+15") that some old batches stored — the replaced unit keeps its record instead of hiding the whole exchange. */
const OLD_BM_ID = /^(?:\d{14,17}|\d[,.]\d{1,10}E\+\d{2})$/i;

const COPY: Record<ReplacedReason, { label: string; value: string }> = {
  expired: { label: "Link expirado · resolvido", value: "link expirado / resolvido" },
  error: { label: "Erro · resolvido", value: "erro / resolvido com troca" },
};

/**
 * Only allowlisted history reaches buyers; archived invitation tokens never leave the server.
 * Full replacement: `expired` covers every unit. Partial replacement: `replaced_units` lists the
 * unit positions that were swapped (one per `expired` entry); the other units stay as delivered.
 */
export function replacementPresentation(payload: unknown, quantity: number) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const p = payload as Record<string, unknown>;
  const repair = p["replacement"];
  if (!repair || typeof repair !== "object" || Array.isArray(repair)) return null;
  const r = repair as Record<string, unknown>;
  const units = deliveryUnits(payload, quantity);
  if (r["version"] !== 1 || !units || !Array.isArray(r["expired"]) || r["expired"].length < 1)
    return null;
  const positions = r["replaced_units"];
  let replaced: Set<number>;
  let order: number[];
  if (positions === undefined) {
    if (r["expired"].length !== quantity) return null;
    replaced = new Set(units.map((_, i) => i));
    order = units.map((_, i) => i);
  } else {
    if (!Array.isArray(positions) || positions.length !== r["expired"].length) return null;
    if (!positions.every((i) => Number.isInteger(i) && i >= 0 && i < quantity)) return null;
    replaced = new Set(positions as number[]);
    if (replaced.size !== positions.length) return null;
    order = positions as number[];
  }
  const at =
    typeof r["recorded_at"] === "string" && !Number.isNaN(Date.parse(r["recorded_at"]))
      ? new Date(r["recorded_at"]).toISOString()
      : null;
  const expired: ExpiredUnit[] = [];
  for (const [k, entry] of (r["expired"] as unknown[]).entries()) {
    if (!entry || typeof entry !== "object") return null;
    const e = entry as Record<string, unknown>;
    if (
      typeof e["id"] !== "string" ||
      !OLD_BM_ID.test(e["id"]) ||
      typeof e["name"] !== "string" ||
      /https?:|token=/i.test(e["name"])
    )
      return null;
    const reason: ReplacedReason = e["reason"] === "error" ? "error" : "expired";
    expired.push({
      id: e["id"],
      name: e["name"],
      status: "expired",
      reason,
      ...COPY[reason],
      replacedBy: order[k] ?? null,
    });
  }
  const presented: PresentedUnit[] = units.map((value, index) => {
    const old = expired.find((e) => e.replacedBy === index);
    return {
      index,
      value,
      status: replaced.has(index) ? "replacement" : "original",
      replaces: old ? { id: old.id, name: old.name } : null,
    };
  });
  return { expired, units: presented, replacedAt: at };
}
