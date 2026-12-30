/** Canonical statuses accepted by the existing support database. */
export const SUPPORT_STATUSES = ["open", "in_progress", "waiting_customer", "closed"] as const;
export function storedSupportStatus(status: string) {
  if (status === "resolved") return "closed";
  if (status === "pending") return "in_progress";
  return status;
}
export function supportStatusPatch(status: string, now: string) {
  const stored = storedSupportStatus(status);
  return { status: stored, closed_at: stored === "closed" ? now : null };
}
