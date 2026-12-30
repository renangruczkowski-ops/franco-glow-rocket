// Regras do alerta de saldo baixo no fornecedor de Proxy (puras, testáveis, sem rede).

/** Abaixo disso o saldo é considerado baixo (R$ 100,00 ≈ 5 proxies ISP pelo custo atual). */
export const LOW_BALANCE_THRESHOLD_CENTS = 10_000;
/** Abaixo disso não dá para comprar nem 1 proxy ISP (custo R$ 17,60). */
export const EMPTY_BALANCE_THRESHOLD_CENTS = 1_760;
/** O saldo é relido no máximo a cada 30 min. */
export const BALANCE_CHECK_EVERY_MS = 30 * 60 * 1000;
/** Enquanto continuar baixo, o aviso se repete a cada 12 h. */
export const BALANCE_REMIND_EVERY_MS = 12 * 60 * 60 * 1000;

export type BalanceLevel = "ok" | "low" | "empty";

export type BalanceAlertState = {
  checked_at?: string | null;
  balance_cents?: number | null;
  alerted_at?: string | null;
  alerted_level?: BalanceLevel | null;
};

/** Converte a resposta GET /balance ({ data: { balance: 0.43, currency: "BRL" } }) em centavos. */
export function parseSupplierBalanceCents(body: unknown): number | null {
  const root = (body ?? {}) as Record<string, unknown>;
  const d = ((root["data"] as Record<string, unknown> | undefined) ?? root) as Record<
    string,
    unknown
  >;
  const currency = d["currency"];
  if (typeof currency === "string" && currency.toUpperCase() !== "BRL") return null;
  const raw = d["balance"] ?? d["amount"];
  const n =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && raw.trim() !== ""
        ? Number(raw.replace(",", "."))
        : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

export function balanceLevel(cents: number): BalanceLevel {
  if (cents < EMPTY_BALANCE_THRESHOLD_CENTS) return "empty";
  if (cents < LOW_BALANCE_THRESHOLD_CENTS) return "low";
  return "ok";
}

export function shouldCheckBalance(state: BalanceAlertState | null, now: number): boolean {
  const last = state?.checked_at ? new Date(state.checked_at).getTime() : 0;
  return !Number.isFinite(last) || now - last >= BALANCE_CHECK_EVERY_MS;
}

/** Decide se avisa agora: primeira vez abaixo do limite, piorou de nível, ou 12 h sem novo aviso. */
export function decideBalanceAlert(
  state: BalanceAlertState | null,
  cents: number,
  now: number,
): { alert: boolean; level: BalanceLevel; next: BalanceAlertState } {
  const level = balanceLevel(cents);
  const checked_at = new Date(now).toISOString();
  if (level === "ok")
    return {
      alert: false,
      level,
      next: { checked_at, balance_cents: cents, alerted_at: null, alerted_level: null },
    };
  const lastAt = state?.alerted_at ? new Date(state.alerted_at).getTime() : NaN;
  const worsened = level === "empty" && state?.alerted_level !== "empty";
  const alert = !Number.isFinite(lastAt) || worsened || now - lastAt >= BALANCE_REMIND_EVERY_MS;
  return {
    alert,
    level,
    next: alert
      ? { checked_at, balance_cents: cents, alerted_at: checked_at, alerted_level: level }
      : {
          checked_at,
          balance_cents: cents,
          alerted_at: state?.alerted_at ?? null,
          alerted_level: state?.alerted_level ?? null,
        },
  };
}

export function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
