// Parser e comparação do catálogo do fornecedor. Puro (sem rede), testável.
// Tolerante a formatos: campos não documentados ficam em `raw`.

export type SupplierKind = "datacenter" | "residential" | "isp" | "mobile" | "unknown";

export type SupplierPlan = {
  slug: string;
  kind: SupplierKind;
  supplier_name: string;
  cost_cents: number | null;
  available: boolean;
  raw: Record<string, unknown>;
  content_hash: string;
};

const KINDS: SupplierKind[] = ["datacenter", "residential", "isp", "mobile"];

export function detectKind(r: Record<string, unknown>): SupplierKind {
  const txt = [r["type"], r["kind"], r["category"], r["product_type"], r["slug"]]
    .filter((v) => typeof v === "string")
    .join(" ")
    .toLowerCase();
  for (const k of KINDS) if (txt.includes(k)) return k;
  if (txt.includes("resid")) return "residential";
  if (txt.includes("dc") || txt.includes("ipv4") || txt.includes("ipv6")) return "datacenter";
  return "unknown";
}

/** Converte "12.50", 12.5, "R$ 12,50" ou valor já em centavos (price_cents) em centavos. */
export function toCostCents(r: Record<string, unknown>): number | null {
  for (const key of ["price_cents", "cost_cents", "amount_cents"]) {
    const v = r[key];
    if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  }
  for (const key of ["price", "cost", "amount", "unit_price"]) {
    let v = r[key];
    if (v && typeof v === "object" && "amount" in (v as object))
      v = (v as Record<string, unknown>)["amount"];
    if (typeof v === "number" && Number.isFinite(v)) return Math.round(v * 100);
    if (typeof v === "string") {
      const n = Number(
        v
          .replace(/[^0-9,.-]/g, "")
          .replace(/\.(?=\d{3}(\D|$))/g, "")
          .replace(",", "."),
      );
      if (Number.isFinite(n) && v.trim() !== "") return Math.round(n * 100);
    }
  }
  return null;
}

function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

export function hashContent(v: unknown): string {
  const s = stableStringify(v);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

export function extractList(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    for (const k of ["data", "plans", "items", "results"])
      if (Array.isArray(b[k])) return b[k] as unknown[];
  }
  return [];
}

export function parsePlans(body: unknown): SupplierPlan[] {
  const out: SupplierPlan[] = [];
  const seen = new Set<string>();
  for (const item of extractList(body)) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const slug = typeof r["slug"] === "string" ? r["slug"].trim() : "";
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const name = [r["name"], r["title"], r["display_name"]].find((v) => typeof v === "string") as
      string | undefined;
    const active = r["active"] ?? r["enabled"] ?? r["available"];
    out.push({
      slug,
      kind: detectKind(r),
      supplier_name: (name ?? slug).slice(0, 200),
      cost_cents: toCostCents(r),
      available: active === undefined ? true : Boolean(active),
      raw: r,
      content_hash: hashContent(r),
    });
  }
  return out;
}

export type CatalogDiff = {
  added: string[];
  removed: string[];
  costChanged: { slug: string; before: number | null; after: number | null }[];
  changed: string[];
};

export function diffCatalog(
  prev: {
    slug: string;
    cost_cents: number | null;
    content_hash: string;
    removed_at?: string | null;
  }[],
  next: SupplierPlan[],
): CatalogDiff {
  const before = new Map(prev.filter((p) => !p.removed_at).map((p) => [p.slug, p]));
  const nextSlugs = new Set(next.map((n) => n.slug));
  const d: CatalogDiff = { added: [], removed: [], costChanged: [], changed: [] };
  for (const n of next) {
    const p = before.get(n.slug);
    if (!p) {
      d.added.push(n.slug);
      continue;
    }
    if ((p.cost_cents ?? null) !== n.cost_cents)
      d.costChanged.push({ slug: n.slug, before: p.cost_cents ?? null, after: n.cost_cents });
    else if (p.content_hash !== n.content_hash) d.changed.push(n.slug);
  }
  for (const slug of before.keys()) if (!nextSlugs.has(slug)) d.removed.push(slug);
  return d;
}

/** Margem por unidade; null quando falta preço ou custo. */
export function marginCents(priceCents: number | null, costCents: number | null): number | null {
  return priceCents == null || costCents == null ? null : priceCents - costCents;
}

/* ---------- Detalhes do plano (GET /plans/{slug}) ---------- */

export type SupplierOpt = { id: string; label: string };
export type SupplierOptions = {
  countries: SupplierOpt[];
  periods: (SupplierOpt & { days?: number })[];
  operators: (SupplierOpt & { country_id?: string })[];
  rotations: SupplierOpt[];
  traffic_gb: number[];
  protocols: string[];
};

const EMPTY: SupplierOptions = {
  countries: [],
  periods: [],
  operators: [],
  rotations: [],
  traffic_gb: [],
  protocols: [],
};

function firstArray(o: Record<string, unknown>, keys: string[]): unknown[] {
  for (const k of keys) if (Array.isArray(o[k])) return o[k] as unknown[];
  return [];
}
function toOpt(v: unknown): SupplierOpt | null {
  if (typeof v === "string" || typeof v === "number")
    return String(v).trim() ? { id: String(v), label: String(v) } : null;
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const id = r["id"] ?? r["code"] ?? r["slug"] ?? r["iso"] ?? r["value"];
  if (typeof id !== "string" && typeof id !== "number") return null;
  const label = [r["label"], r["name"], r["title"]].find(
    (x) => typeof x === "string" && x.trim(),
  ) as string | undefined;
  return { id: String(id), label: label ?? String(id) };
}
const opts = (list: unknown[]) => {
  const seen = new Set<string>();
  return list.flatMap((v) => {
    const o = toOpt(v);
    if (!o || seen.has(o.id)) return [];
    seen.add(o.id);
    return [o];
  });
};

/** Extrai só as escolhas que o fornecedor realmente informou. Campos ausentes ficam vazios — nada é inventado. */
export function extractSupplierOptions(body: unknown): SupplierOptions {
  if (!body || typeof body !== "object") return { ...EMPTY };
  if (Array.isArray(body)) return { ...EMPTY, countries: opts(body) };
  const b0 = body as Record<string, unknown>;
  if (Array.isArray(b0["data"])) return { ...EMPTY, countries: opts(b0["data"] as unknown[]) };
  const b = (
    b0["data"] && typeof b0["data"] === "object" && !Array.isArray(b0["data"]) ? b0["data"] : b0
  ) as Record<string, unknown>;
  const periods = firstArray(b, ["periods", "durations", "billing_cycles", "cycles"]).flatMap(
    (v) => {
      const o = toOpt(v);
      if (!o) return [];
      const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
      const d = Number(r["days"] ?? r["duration_days"]);
      return [Number.isInteger(d) && d > 0 ? { ...o, days: d } : o];
    },
  );
  const operators = firstArray(b, ["operators", "carriers", "isps"]).flatMap((v) => {
    const o = toOpt(v);
    if (!o) return [];
    const c =
      v && typeof v === "object"
        ? ((v as Record<string, unknown>)["country_id"] ??
          (v as Record<string, unknown>)["country"])
        : undefined;
    return [typeof c === "string" || typeof c === "number" ? { ...o, country_id: String(c) } : o];
  });
  const traffic = firstArray(b, ["traffic_gb", "traffic", "packages", "gb_packages"]).flatMap(
    (v) => {
      const n =
        typeof v === "number"
          ? v
          : Number(
              v && typeof v === "object"
                ? ((v as Record<string, unknown>)["gb"] ??
                    (v as Record<string, unknown>)["traffic_gb"])
                : v,
            );
      return Number.isInteger(n) && n > 0 ? [n] : [];
    },
  );
  const protocols = firstArray(b, ["protocols"]).flatMap((v) =>
    typeof v === "string" && v.trim() ? [v.trim().toUpperCase()] : [],
  );
  return {
    countries: opts(firstArray(b, ["countries", "locations", "geo", "regions"])),
    periods,
    operators,
    rotations: opts(firstArray(b, ["rotations", "rotation_options", "rotation_types"])),
    traffic_gb: [...new Set(traffic)].sort((a, b2) => a - b2),
    protocols: [...new Set(protocols)],
  };
}

type FrancoOptions = {
  traffic: { gb: number }[];
  countries: { id: string }[];
  periods: { id: string }[];
  operators: { id: string }[];
  rotations: { id: string }[];
};

/** Mantém apenas as opções Franco que o fornecedor também oferece. Lista vazia do fornecedor = sem restrição informada. */
export function restrictToSupplier<T extends FrancoOptions>(
  franco: T,
  sup: SupplierOptions | null | undefined,
): T {
  if (!sup) return franco;
  const ids = (l: SupplierOpt[]) => new Set(l.map((x) => x.id));
  const keep = <X extends { id: string }>(list: X[], allowed: SupplierOpt[]) =>
    allowed.length ? list.filter((x) => ids(allowed).has(x.id)) : list;
  return {
    ...franco,
    traffic: sup.traffic_gb.length
      ? franco.traffic.filter((t) => sup.traffic_gb.includes(t.gb))
      : franco.traffic,
    countries: keep(franco.countries, sup.countries),
    periods: keep(franco.periods, sup.periods),
    operators: keep(franco.operators, sup.operators),
    rotations: keep(franco.rotations, sup.rotations),
  };
}

export type Pending = { code: string; label: string };

/** O que falta para um plano do fornecedor poder ser apresentado com preço Franco. Não ativa nada. */
export function mappingPending(input: {
  kind: string;
  linkedPlan: {
    price_cents: number | null;
    active: boolean;
    is_qa: boolean;
    options: FrancoOptions;
  } | null;
  supplier: SupplierOptions | null;
  detailFetched: boolean;
}): Pending[] {
  const p: Pending[] = [];
  if (!input.detailFetched) p.push({ code: "detail", label: "Ler detalhes do plano" });
  if (input.kind === "unknown") p.push({ code: "kind", label: "Tipo não identificado" });
  const plan = input.linkedPlan;
  if (!plan) {
    p.push({ code: "link", label: "Ligar a um plano Franco" });
    return p;
  }
  const sup = input.supplier ?? EMPTY;
  const miss = (label: string, a: string[], b: string[]) => {
    const m = a.filter((x) => !b.includes(x));
    if (m.length)
      p.push({ code: `price:${label}`, label: `Sem preço Franco: ${label} (${m.length})` });
  };
  if (input.kind === "datacenter" && plan.price_cents == null)
    p.push({ code: "price", label: "Definir preço Franco por IP" });
  if (input.kind === "residential") {
    if (sup.traffic_gb.length)
      miss(
        "pacotes GB",
        sup.traffic_gb.map(String),
        plan.options.traffic.map((t) => String(t.gb)),
      );
    else if (!plan.options.traffic.length)
      p.push({ code: "price:traffic", label: "Definir pacotes GB com preço Franco" });
  }
  if (input.kind === "isp" || input.kind === "mobile") {
    if (sup.periods.length)
      miss(
        "períodos",
        sup.periods.map((x) => x.id),
        plan.options.periods.map((x) => x.id),
      );
    else if (!plan.options.periods.length)
      p.push({ code: "price:periods", label: "Definir períodos com preço Franco" });
    if (sup.countries.length) {
      const m = sup.countries.filter((c) => !plan.options.countries.some((x) => x.id === c.id));
      if (m.length) p.push({ code: "map:countries", label: `Países não mapeados (${m.length})` });
    }
  }
  if (plan.is_qa) p.push({ code: "qa", label: "Plano ligado ainda é QA" });
  if (!plan.active) p.push({ code: "inactive", label: "Plano Franco pausado (ativação manual)" });
  return p;
}
