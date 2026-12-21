/**
 * Refresh every 10 seconds while visible; respect provider cooldowns.
 */
export const POLL_BASE_MS = 10_000;
export const POLL_MAX_MS = 60_000;
export const POLL_IDLE_STOP_MS = 10 * 60_000;

export type PollState = { emptyStreak: number; lastNewAt: number; rateLimitedUntil: number };

/** Retorna o atraso até a próxima consulta, ou null para parar a atualização automática. */
export function nextPollDelay(s: PollState, now: number, visible: boolean): number | null {
  if (!visible) return null;
  return Math.max(POLL_BASE_MS, s.rateLimitedUntil - now);
}
