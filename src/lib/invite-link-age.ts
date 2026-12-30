/**
 * Validade dos links de convite de BM (Meta expira em 30 dias).
 * Regra da dona: avisar no dia 25 (5 dias antes) e de novo depois do dia 30; nunca pausar sozinho.
 */
export const LINK_LIFETIME_DAYS = 30;
export const LINK_WARN_DAYS = 25;
const DAY = 24 * 60 * 60 * 1000;

/** Data de hoje em São Paulo no formato AAAA-MM-DD. */
export function saoPauloDay(now: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

/** Hora (0–23) atual em São Paulo. */
export function saoPauloHour(now: number): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date(now)),
  );
}

/** Dias inteiros desde a geração do link (datas AAAA-MM-DD, calendário). */
export function linkAgeDays(generatedOn: string, today: string): number {
  return Math.floor(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${generatedOn}T00:00:00Z`)) / DAY,
  );
}

export type LinkAgeLevel = "ok" | "warn" | "expired";
export function linkAgeLevel(ageDays: number): LinkAgeLevel {
  if (ageDays >= LINK_LIFETIME_DAYS) return "expired";
  if (ageDays >= LINK_WARN_DAYS) return "warn";
  return "ok";
}

/** Dia em que o link completa 30 dias (AAAA-MM-DD). */
export function linkExpiryDay(generatedOn: string): string {
  return new Date(Date.parse(`${generatedOn}T00:00:00Z`) + LINK_LIFETIME_DAYS * DAY)
    .toISOString()
    .slice(0, 10);
}

/**
 * Data escrita na planilha ("23/11", "23/11/2026" ou número de série do Google) → AAAA-MM-DD.
 * Sem ano, usa o ano de hoje; se a data cair no futuro, é do ano anterior.
 */
export function parseSheetDate(value: unknown, today: string): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 20000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(value) * DAY).toISOString().slice(0, 10);
  }
  const m = /^\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*$/.exec(String(value ?? ""));
  if (!m) return null;
  const d = Number(m[1]),
    mo = Number(m[2]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (y < 100) y += 2000;
  const iso = (yy: number) => `${yy}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const date = new Date(`${iso(y)}T00:00:00Z`);
  if (date.getUTCDate() !== d) return null;
  if (!m[3] && iso(y) > today) y -= 1;
  return iso(y);
}

export type LinkUnit = { productId: number; productName: string; generatedOn: string };
export type LinkAgeGroup = {
  productId: number;
  productName: string;
  generatedOn: string;
  expiresOn: string;
  ageDays: number;
  level: Exclude<LinkAgeLevel, "ok">;
  count: number;
};

/** Agrupa as unidades à venda que já precisam de aviso (por produto e data do link). */
export function groupLinkAlerts(units: LinkUnit[], today: string): LinkAgeGroup[] {
  const map = new Map<string, LinkAgeGroup>();
  for (const u of units) {
    const ageDays = linkAgeDays(u.generatedOn, today);
    const level = linkAgeLevel(ageDays);
    if (level === "ok") continue;
    const key = `${u.productId}:${u.generatedOn}`;
    const g = map.get(key);
    if (g) g.count++;
    else
      map.set(key, {
        productId: u.productId,
        productName: u.productName,
        generatedOn: u.generatedOn,
        expiresOn: linkExpiryDay(u.generatedOn),
        ageDays,
        level,
        count: 1,
      });
  }
  return [...map.values()].sort((a, b) =>
    a.level === b.level ? b.ageDays - a.ageDays : a.level === "expired" ? -1 : 1,
  );
}

/** Avisa uma vez por dia (horário de São Paulo), a partir das 9h. */
export function shouldSendDailyAlert(lastDay: string | null | undefined, now: number): boolean {
  return saoPauloHour(now) >= 9 && lastDay !== saoPauloDay(now);
}

export function formatDayBr(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Texto da coluna "Status no site" da planilha da dona quando a BM é vendida. */
function saoPauloWhen(at: string | null): string {
  return at
    ? new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
        .format(new Date(at))
        .replace(", ", " às ")
    : "";
}

export function soldSheetText(orderNumber: number | null, soldAt: string | null): string {
  const when = saoPauloWhen(soldAt);
  return `🔴 Vendido${orderNumber ? ` · pedido #${orderNumber}` : ""}${when ? ` · ${when}` : ""}`;
}

/** Coluna "Venda" da planilha: só pedido e data/hora de São Paulo. */
export function saleSheetText(orderNumber: number | null, soldAt: string | null): string {
  const when = saoPauloWhen(soldAt);
  return [orderNumber ? `Pedido #${orderNumber}` : "", when].filter(Boolean).join(" · ");
}
