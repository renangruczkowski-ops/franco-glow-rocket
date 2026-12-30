/** Cálculo puro do preço de Proxy — usado no navegador (prévia) e no servidor (valor final). */
export type DeviceOption = { devices: number; price_delta_cents: number };
export type ProtocolOption = { protocol: string; price_delta_cents: number };

export type PublicProxyPlan = {
  id: string;
  code: string;
  public_name: string;
  short_description: string;
  description: string;
  protocols: string[];
  locations: string[];
  min_quantity: number;
  max_quantity: number;
  cycle_days: number;
  price_cents: number | null;
  currency: string;
  default_devices: number;
  device_options: DeviceOption[];
  protocol_options: ProtocolOption[];
  replacement_policy: string;
  featured: boolean;
  is_qa: boolean;
};

export type ProxyPurpose = { code: string; label: string; description: string };

export type ProxySelection = {
  planCode: string;
  location: string;
  protocol: string;
  purpose: string;
  quantity: number;
  devices: number;
};

export type Quote =
  | {
      ok: true;
      unitCents: number;
      totalCents: number;
      baseCents: number;
      protocolDelta: number;
      deviceDelta: number;
      cycleDays: number;
    }
  | { ok: false; reason: string };

export function parseDeviceOptions(value: unknown): DeviceOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    const o = v as Record<string, unknown>;
    const devices = Number(o?.["devices"]);
    const delta = Number(o?.["price_delta_cents"] ?? 0);
    return Number.isInteger(devices) && devices > 0 && Number.isFinite(delta) && delta >= 0
      ? [{ devices, price_delta_cents: Math.round(delta) }]
      : [];
  });
}

export function parseProtocolOptions(value: unknown): ProtocolOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    const o = v as Record<string, unknown>;
    const protocol = typeof o?.["protocol"] === "string" ? (o["protocol"] as string).trim() : "";
    const delta = Number(o?.["price_delta_cents"] ?? 0);
    return protocol && Number.isFinite(delta) && delta >= 0
      ? [{ protocol, price_delta_cents: Math.round(delta) }]
      : [];
  });
}

export function clampProxyQuantity(
  plan: Pick<PublicProxyPlan, "min_quantity" | "max_quantity">,
  value: number,
) {
  const n = Number.isFinite(value) ? Math.floor(value) : plan.min_quantity;
  return Math.min(plan.max_quantity, Math.max(plan.min_quantity, n));
}

/** Valida a combinação e calcula o total. Nunca devolve preço para combinação inválida. */
export function quoteProxy(
  plan: PublicProxyPlan | undefined,
  sel: Omit<ProxySelection, "planCode" | "purpose">,
): Quote {
  if (!plan) return { ok: false, reason: "Escolha um plano." };
  if (plan.price_cents == null)
    return { ok: false, reason: "Preço deste plano ainda não definido." };
  if (!plan.locations.includes(sel.location))
    return { ok: false, reason: "Localização indisponível para este plano." };
  const protocolOpt =
    plan.protocol_options.find((p) => p.protocol === sel.protocol) ??
    (plan.protocols.includes(sel.protocol)
      ? { protocol: sel.protocol, price_delta_cents: 0 }
      : undefined);
  if (!protocolOpt) return { ok: false, reason: "Protocolo indisponível para este plano." };
  const deviceOpt =
    plan.device_options.find((d) => d.devices === sel.devices) ??
    (sel.devices === plan.default_devices
      ? { devices: sel.devices, price_delta_cents: 0 }
      : undefined);
  if (!deviceOpt) return { ok: false, reason: "Opção de dispositivos indisponível." };
  if (
    !Number.isInteger(sel.quantity) ||
    sel.quantity < plan.min_quantity ||
    sel.quantity > plan.max_quantity
  ) {
    return {
      ok: false,
      reason: `Quantidade deve ficar entre ${plan.min_quantity} e ${plan.max_quantity}.`,
    };
  }
  const unitCents = plan.price_cents + protocolOpt.price_delta_cents + deviceOpt.price_delta_cents;
  return {
    ok: true,
    unitCents,
    totalCents: unitCents * sel.quantity,
    baseCents: plan.price_cents,
    protocolDelta: protocolOpt.price_delta_cents,
    deviceDelta: deviceOpt.price_delta_cents,
    cycleDays: plan.cycle_days,
  };
}

export const PROXY_STATUS_LABEL: Record<string, string> = {
  awaiting_payment: "Aguardando pagamento",
  provisioning: "Provisionando",
  provisioning_failed: "Falha no provisionamento",
  active: "Ativa",
  partial: "Parcial",
  renewal_window: "Janela de renovação",
  expired: "Expirada",
  cancelled: "Cancelada",
};

export const PROXY_STATUSES = Object.keys(PROXY_STATUS_LABEL);

/** Sem pagamento e fornecedor validados, nenhum estado autoriza novo aceite. Desligar um registro legado continua permitido. */
export function proxyRenewalChange(
  status: string | null,
  currentlyEnabled: boolean,
  requestedEnabled: boolean,
): "unavailable" | "unchanged" | "revoke" {
  if (requestedEnabled || !status) return "unavailable";
  return currentlyEnabled ? "revoke" : "unchanged";
}

export function proxyCode(number: number) {
  return `PX-${String(number).padStart(6, "0")}`;
}

export const AUTO_RENEW_TERMS_VERSION = "2026-09-v1";

/* ---------------- Tipos de produto (datacenter / residencial / ISP / mobile) ---------------- */

export type ProductKind = "datacenter" | "residential" | "isp" | "mobile";
export const PRODUCT_KINDS: ProductKind[] = ["datacenter", "residential", "isp", "mobile"];
export const PRODUCT_KIND_LABEL: Record<ProductKind, string> = {
  datacenter: "Datacenter",
  residential: "Residencial",
  isp: "ISP",
  mobile: "Mobile",
};
export const PRODUCT_KIND_HINT: Record<ProductKind, string> = {
  datacenter: "Escolha protocolo, localização e quantidade conforme o plano.",
  residential: "Escolha o pacote de tráfego em GB disponível no plano.",
  isp: "Configure país, período e opções disponíveis no plano.",
  mobile: "Configure país, período e opções disponíveis no plano.",
};

type Opt = { id: string; label: string };
export type BandwidthOption = { mbps: number; price_delta_cents: number };
export type TrafficOption = { gb: number; price_cents: number };
export type PeriodOption = { id: string; label: string; days: number; price_cents: number };
export type KindOptions = {
  bandwidth: BandwidthOption[];
  traffic: TrafficOption[];
  countries: Opt[];
  periods: PeriodOption[];
  operators: (Opt & { country_id?: string })[];
  rotations: Opt[];
  target_sections: Opt[];
  /** Código do fornecedor para cada localização (label exibido → code enviado). */
  location_codes: Opt[];
  /** Informações técnicas vindas do catálogo do fornecedor (somente exibição). */
  supplier_info: SupplierInfo;
};
export type SupplierInfo = {
  features: string[];
  specs: Opt[];
  coverage: string | null;
  free_rotations: number | null;
  duration_days: number | null;
  custom_gb: { min: number; max: number } | null;
  supplier_slug: string | null;
};

const num = (v: unknown) =>
  typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
const optList = (v: unknown): Opt[] =>
  arr(v).flatMap((o) => {
    const id = o?.["id"] ?? o?.["code"];
    const label = o?.["label"] ?? o?.["name"];
    return (typeof id === "string" || typeof id === "number") && String(id).trim()
      ? [{ id: String(id), label: typeof label === "string" && label.trim() ? label : String(id) }]
      : [];
  });

/** Lê opções do plano. Só entra o que tem forma válida — nada é inventado. */
export function parseKindOptions(value: unknown): KindOptions {
  const o = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    bandwidth: arr(o["bandwidth"]).flatMap((b) => {
      const m = num(b?.["mbps"]);
      const d = num(b?.["price_delta_cents"] ?? 0);
      return Number.isInteger(m) && m > 0 && Number.isFinite(d) && d >= 0
        ? [{ mbps: m, price_delta_cents: Math.round(d) }]
        : [];
    }),
    traffic: arr(o["traffic"]).flatMap((t) => {
      const g = num(t?.["gb"]);
      const p = num(t?.["price_cents"]);
      return Number.isInteger(g) && g > 0 && Number.isFinite(p) && p >= 0
        ? [{ gb: g, price_cents: Math.round(p) }]
        : [];
    }),
    countries: optList(o["countries"]),
    periods: arr(o["periods"]).flatMap((p) => {
      const base = optList([p])[0];
      const days = num(p?.["days"]);
      const price = num(p?.["price_cents"]);
      return base && Number.isInteger(days) && days > 0 && Number.isFinite(price) && price >= 0
        ? [{ ...base, days, price_cents: Math.round(price) }]
        : [];
    }),
    operators: arr(o["operators"]).flatMap((p) => {
      const base = optList([p])[0];
      if (!base) return [];
      const c = p?.["country_id"];
      return [c == null ? base : { ...base, country_id: String(c) }];
    }),
    rotations: optList(o["rotations"]),
    target_sections: optList(o["target_sections"]),
    location_codes: optList(o["location_codes"]),
    supplier_info: parseSupplierInfo(o["supplier_info"]),
  };
}

function parseSupplierInfo(v: unknown): SupplierInfo {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
  const n = (x: unknown) => {
    const y = num(x);
    return Number.isFinite(y) ? y : null;
  };
  const cg = o["custom_gb"] as Record<string, unknown> | undefined;
  const min = n(cg?.["min"]);
  const max = n(cg?.["max"]);
  return {
    features: Array.isArray(o["features"])
      ? (o["features"] as unknown[]).flatMap((f) => (str(f) ? [str(f)!] : [])).slice(0, 12)
      : [],
    specs: optList(o["specs"]),
    coverage: str(o["coverage"]),
    free_rotations: n(o["free_rotations"]),
    duration_days: n(o["duration_days"]),
    custom_gb: min != null && max != null && max >= min ? { min, max } : null,
    supplier_slug: str(o["supplier_slug"]),
  };
}

export function asKind(v: unknown): ProductKind {
  return PRODUCT_KINDS.includes(v as ProductKind) ? (v as ProductKind) : "datacenter";
}

/** unavailable_reason: plano ligado ao fornecedor cujo catálogo não permite contratação agora (só leitura, não é selecionável). */
export type KindPlan = PublicProxyPlan & {
  product_kind: ProductKind;
  options: KindOptions;
  unavailable_reason?: string | null | undefined;
  quantity_step?: number;
  quick_quantities?: number[];
  allowed_purposes?: string[];
  recommended_purpose?: string | null;
};

export type KindSelection = {
  location: string;
  protocol: string;
  quantity: number;
  devices: number;
  bandwidthMbps?: number | null | undefined;
  trafficGb?: number | null | undefined;
  countryId?: string | null | undefined;
  periodId?: string | null | undefined;
  operatorId?: string | null | undefined;
  rotationId?: string | null | undefined;
  targetSectionId?: string | null | undefined;
};

export type QuoteLine = { label: string; cents: number };
export type KindQuote =
  | {
      ok: true;
      unitCents: number;
      totalCents: number;
      cycleDays: number;
      units: number;
      unitLabel: string;
      lines: QuoteLine[];
      config: Record<string, string | number>;
    }
  | { ok: false; reason: string };

const pick = <T extends { id: string }>(list: T[], id: string | null | undefined) =>
  list.find((x) => x.id === id);

/** Cálculo por tipo. Opções só são aceitas se existirem no plano. */
export function quoteKind(plan: KindPlan | undefined, sel: KindSelection): KindQuote {
  if (!plan) return { ok: false, reason: "Escolha um plano." };
  const o = plan.options;
  if (plan.product_kind === "datacenter") {
    const base = quoteProxy(plan, sel);
    if (!base.ok) return base;
    let bw = 0;
    const config: Record<string, string | number> = {
      location: sel.location,
      protocol: sel.protocol,
      devices: sel.devices,
      quantity: sel.quantity,
    };
    const lc = o.location_codes.find((x) => x.label === sel.location);
    if (lc) config["location_code"] = lc.id;
    if (o.bandwidth.length) {
      const b = o.bandwidth.find((x) => x.mbps === sel.bandwidthMbps);
      if (!b) return { ok: false, reason: "Escolha o limite de banda." };
      bw = b.price_delta_cents;
      config["bandwidth_limit_mbps"] = b.mbps;
    }
    const unit = base.unitCents + bw;
    const lines: QuoteLine[] = [{ label: "Preço base por proxy", cents: base.baseCents }];
    if (base.protocolDelta)
      lines.push({ label: `Protocolo ${sel.protocol}`, cents: base.protocolDelta });
    if (base.deviceDelta)
      lines.push({ label: `${sel.devices} dispositivos`, cents: base.deviceDelta });
    if (bw) lines.push({ label: `Banda ${sel.bandwidthMbps} Mbps`, cents: bw });
    return {
      ok: true,
      unitCents: unit,
      totalCents: unit * sel.quantity,
      cycleDays: plan.cycle_days,
      units: sel.quantity,
      unitLabel: "proxy",
      lines,
      config,
    };
  }
  if (plan.product_kind === "residential") {
    const t = o.traffic.find((x) => x.gb === sel.trafficGb);
    if (!t)
      return {
        ok: false,
        reason: o.traffic.length
          ? "Escolha o pacote de tráfego."
          : "Pacotes de tráfego ainda não definidos.",
      };
    const config: Record<string, string | number> = { traffic_gb: t.gb };
    if (o.countries.length) {
      const c = pick(o.countries, sel.countryId);
      if (!c) return { ok: false, reason: "Escolha o país." };
      config["country"] = c.label;
    }
    return {
      ok: true,
      unitCents: t.price_cents,
      totalCents: t.price_cents,
      cycleDays: plan.cycle_days,
      units: 1,
      unitLabel: `pacote de ${t.gb} GB`,
      lines: [{ label: `Tráfego ${t.gb} GB`, cents: t.price_cents }],
      config,
    };
  }
  // ISP / mobile
  const country = pick(o.countries, sel.countryId);
  if (!country)
    return {
      ok: false,
      reason: o.countries.length ? "Escolha o país." : "Países ainda não definidos.",
    };
  const period = pick(o.periods, sel.periodId);
  if (!period)
    return {
      ok: false,
      reason: o.periods.length ? "Escolha o período." : "Períodos ainda não definidos.",
    };
  const config: Record<string, string | number> = {
    country: country.label,
    country_id: country.id,
    period: period.label,
    period_id: period.id,
    quantity: sel.quantity,
  };
  const ops = o.operators.filter((x) => !x.country_id || x.country_id === country.id);
  if (ops.length) {
    const op = pick(ops, sel.operatorId);
    if (!op) return { ok: false, reason: "Escolha a operadora." };
    config["operator"] = op.label;
    config["operator_id"] = op.id;
  }
  if (o.rotations.length) {
    const r = pick(o.rotations, sel.rotationId);
    if (!r) return { ok: false, reason: "Escolha a rotação." };
    config["rotation"] = r.label;
    config["rotation_id"] = r.id;
  }
  if (o.target_sections.length) {
    const s = pick(o.target_sections, sel.targetSectionId);
    if (!s) return { ok: false, reason: "Escolha a seção de destino." };
    config["target_section"] = s.label;
  }
  if (
    !Number.isInteger(sel.quantity) ||
    sel.quantity < plan.min_quantity ||
    sel.quantity > plan.max_quantity
  )
    return {
      ok: false,
      reason: `Quantidade deve ficar entre ${plan.min_quantity} e ${plan.max_quantity}.`,
    };
  return {
    ok: true,
    unitCents: period.price_cents,
    totalCents: period.price_cents * sel.quantity,
    cycleDays: period.days,
    units: sel.quantity,
    unitLabel: "proxy",
    lines: [{ label: `${period.label} por proxy`, cents: period.price_cents }],
    config,
  };
}

/** Identificadores técnicos enviados ao fornecedor: guardados, mas não exibidos ao cliente. */
export function isTechnicalConfigKey(k: string) {
  return k.endsWith("_id") || k.endsWith("_code");
}

/** Rótulos legíveis para exibir a configuração salva. */
export const CONFIG_LABEL: Record<string, string> = {
  location: "Localização",
  protocol: "Protocolo",
  devices: "Dispositivos",
  quantity: "Quantidade",
  bandwidth_limit_mbps: "Banda (Mbps)",
  traffic_gb: "Tráfego (GB)",
  country: "País",
  period: "Período",
  operator: "Operadora",
  rotation: "Rotação",
  target_section: "Seção de destino",
};
