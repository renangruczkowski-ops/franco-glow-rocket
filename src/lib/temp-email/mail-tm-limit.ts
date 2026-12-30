/** Pure policy; state must be supplied and updated atomically by coordinated server storage. */
export const MAIL_TM_REQUESTS_PER_SECOND = 8;
export function consumeMailTmPermit(
  timestamps: number[],
  now: number,
): { allowed: boolean; timestamps: number[] } {
  const recent = timestamps.filter((t) => t > now - 1000);
  if (recent.length >= MAIL_TM_REQUESTS_PER_SECOND) return { allowed: false, timestamps: recent };
  return { allowed: true, timestamps: [...recent, now] };
}
