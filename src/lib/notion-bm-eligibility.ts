import { parseBmInfo } from "./bm-stock";

export type NotionCandidate = {
  title: string;
  info: string | null;
  price_cents: number | null;
  available: boolean;
  sold_at?: string | null;
  missing_since?: string | null;
};

/**
 * Regra da dona: toda BM do Notion entra obrigatoriamente na vitrine.
 * Só ficam de fora as que o próprio Notion diz que não estão à venda
 * (vendida/indisponível/ausente) e linhas vazias (sem nome de BM ou sem preço).
 * Formato da descrição (ano, contas, gastos, limite) NUNCA segura a BM.
 */
export function notionBmReviewReasons(item: NotionCandidate): string[] {
  const reasons: string[] = [];
  if (!item.available || item.sold_at) reasons.push("Indisponível ou vendido no Notion.");
  if (item.missing_since) reasons.push("Ausente na última leitura do Notion.");
  if (!Number.isSafeInteger(item.price_cents) || (item.price_cents ?? 0) <= 0)
    reasons.push("Preço não preenchido no Notion.");
  if (!/\bBMS?\b/i.test(item.title)) reasons.push("Linha sem nome de BM no Notion.");
  return reasons;
}

/**
 * Pacotes de BMS (ex.: "100 BMS VERIFICADAS…") não têm os dados das BMS guardados
 * para entrega automática: a retirada é pelo WhatsApp, igual na Loja (#284/#285).
 * Regra da dona em 23/11: pacote na vitrine BMS com Gastos vende só pelo WhatsApp.
 */
export function notionBmSaleMode(
  item: Pick<NotionCandidate, "title">,
): "ready_delivery" | "whatsapp_only" {
  return /\b\d{2,}\s*BMS?\b/i.test(item.title) || /\bPACOTE\b/i.test(item.title)
    ? "whatsapp_only"
    : "ready_delivery";
}

/** Avisos só informativos no Admin; não impedem a entrada na vitrine. */
export function notionBmDataWarnings(item: Pick<NotionCandidate, "info">): string[] {
  const parsed = parseBmInfo(item.info);
  const warnings: string[] = [];
  if (!parsed.year) warnings.push("Ano de criação não encontrado na descrição.");
  if (parsed.totalSpend === null) warnings.push("Gastos totais não encontrados na descrição.");
  if (!parsed.accounts.length) warnings.push("Contas não encontradas na descrição.");
  if (parsed.accounts.some((a) => !a.unlimited && a.limit == null))
    warnings.push("Limite de alguma conta não encontrado na descrição.");
  return warnings;
}
