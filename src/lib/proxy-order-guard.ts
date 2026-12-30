import { extractSupplierOptions, restrictToSupplier } from "@/lib/proxybr-catalog";
import type { KindPlan } from "@/lib/proxy-pricing";

/** Linha do espelho do fornecedor necessária para revalidar um pedido. */
export type SupplierCatalogRow = {
  slug: string;
  kind: string;
  available: boolean;
  removed_at: string | null;
  supplier_options: unknown;
  detail_fetched_at: string | null;
  content_hash?: string | null;
};

/** Detalhes do fornecedor mais antigos que isso não servem para validar pedido. */
export const ORDER_DETAIL_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type OrderablePlan =
  { ok: true; plan: KindPlan; linked: boolean } | { ok: false; reason: string };

/**
 * Decide com que opções um pedido pode ser validado.
 * - Plano sem slug (QA local): segue com as opções Franco, sem mudança.
 * - Plano ligado: exige item atual, disponível, do mesmo tipo e com detalhes recentes;
 *   as opções Franco (que carregam o preço) ficam restritas às informadas pelo fornecedor.
 * O cálculo final continua em quoteKind, que só aceita opções presentes no plano resultante.
 */
export function resolveOrderablePlan(
  plan: KindPlan,
  supplierSlug: string | null | undefined,
  row: SupplierCatalogRow | null | undefined,
  now: number = Date.now(),
): OrderablePlan {
  if (!supplierSlug) return { ok: true, plan, linked: false };
  if (!row || row.slug !== supplierSlug)
    return {
      ok: false,
      reason: "Catálogo do fornecedor indisponível para este plano. Tente mais tarde.",
    };
  if (row.removed_at) return { ok: false, reason: "Este plano saiu do catálogo do fornecedor." };
  if (!row.available)
    return { ok: false, reason: "Este plano está indisponível no fornecedor no momento." };
  if (row.kind === "unknown")
    return { ok: false, reason: "Tipo do plano ainda não identificado. Tente mais tarde." };
  if (row.kind !== plan.product_kind)
    return { ok: false, reason: "O tipo deste plano não confere com o catálogo do fornecedor." };
  if (!row.detail_fetched_at)
    return { ok: false, reason: "Detalhes do plano ainda não foram lidos do fornecedor." };
  const age = now - new Date(row.detail_fetched_at).getTime();
  if (!Number.isFinite(age) || age > ORDER_DETAIL_MAX_AGE_MS)
    return { ok: false, reason: "Catálogo do fornecedor desatualizado. Tente mais tarde." };

  const sup = extractSupplierOptions(row.supplier_options);
  const options = restrictToSupplier(plan.options, sup);
  // Operadora: se o fornecedor informa o país dela, esse vínculo prevalece.
  if (sup.operators.length) {
    const byId = new Map(sup.operators.map((o) => [o.id, o.country_id]));
    options.operators = options.operators.map((o) => {
      const c = byId.get(o.id);
      return c ? { ...o, country_id: c } : o;
    });
  }
  let { protocols, protocol_options } = plan;
  if (sup.protocols.length) {
    const allowed = new Set(sup.protocols.map((p) => p.toUpperCase()));
    protocols = protocols.filter((p) => allowed.has(p.toUpperCase()));
    protocol_options = protocol_options.filter((p) => allowed.has(p.protocol.toUpperCase()));
  }
  return { ok: true, linked: true, plan: { ...plan, options, protocols, protocol_options } };
}

export type OrderFields = {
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

const FIELD_LABEL: Record<keyof OrderFields, string> = {
  location: "localização",
  protocol: "protocolo",
  quantity: "quantidade",
  devices: "dispositivos",
  bandwidthMbps: "limite de banda",
  trafficGb: "pacote de tráfego",
  countryId: "país",
  periodId: "período",
  operatorId: "operadora",
  rotationId: "rotação",
  targetSectionId: "seção de destino",
};

/** Campos que cada família aceita com valor efetivo. Os demais só podem vir neutros. */
export const APPLICABLE_FIELDS: Record<string, (keyof OrderFields)[]> = {
  datacenter: ["location", "protocol", "quantity", "devices", "bandwidthMbps"],
  residential: ["trafficGb", "countryId"],
  isp: ["quantity", "countryId", "periodId", "operatorId", "rotationId", "targetSectionId"],
  mobile: ["quantity", "countryId", "periodId", "operatorId", "rotationId", "targetSectionId"],
};

/** Valor neutro por contrato: null/ausente/"" para opções; 1 para quantidade e dispositivos (mínimo do formulário). */
function isNeutral(key: keyof OrderFields, v: unknown): boolean {
  if (v === null || v === undefined || v === "") return true;
  return (key === "quantity" || key === "devices") && v === 1;
}

/** Rejeita campo não aplicável ao tipo quando enviado com valor efetivo (ex.: GB num Datacenter). */
export function inapplicableFieldError(kind: string, sel: OrderFields): string | null {
  const allowed = APPLICABLE_FIELDS[kind];
  if (!allowed) return "Tipo de plano inválido.";
  const bad = (Object.keys(FIELD_LABEL) as (keyof OrderFields)[]).filter(
    (k) => !allowed.includes(k) && !isNeutral(k, sel[k]),
  );
  return bad.length
    ? `Campos não permitidos para este tipo de plano: ${bad.map((k) => FIELD_LABEL[k]).join(", ")}.`
    : null;
}

/** Monta o envio do navegador só com os campos da família; o resto vai neutro. */
export function applicablePayload(kind: string, sel: OrderFields): Required<OrderFields> {
  const allowed = APPLICABLE_FIELDS[kind] ?? [];
  const has = (k: keyof OrderFields) => allowed.includes(k);
  return {
    location: has("location") ? sel.location : "",
    protocol: has("protocol") ? sel.protocol : "",
    quantity: has("quantity") ? sel.quantity : 1,
    devices: has("devices") ? sel.devices : 1,
    bandwidthMbps: has("bandwidthMbps") ? (sel.bandwidthMbps ?? null) : null,
    trafficGb: has("trafficGb") ? (sel.trafficGb ?? null) : null,
    countryId: has("countryId") ? (sel.countryId ?? null) : null,
    periodId: has("periodId") ? (sel.periodId ?? null) : null,
    operatorId: has("operatorId") ? (sel.operatorId ?? null) : null,
    rotationId: has("rotationId") ? (sel.rotationId ?? null) : null,
    targetSectionId: has("targetSectionId") ? (sel.targetSectionId ?? null) : null,
  };
}
