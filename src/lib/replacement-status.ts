/** Etapas de uma reposição na Central de ativos. Só leitura: nunca cria, altera ou entrega nada. */
export type ReplacementStage = "pending" | "in_progress" | "done";

export const REPLACEMENT_STAGE_LABEL: Record<ReplacementStage, string> = {
  pending: "Pendente",
  in_progress: "Em andamento",
  done: "Concluída",
};

const REQUEST_RE =
  /(troca|trocar|reposi|repor|expir|caiu|ca[ií]da|link|erro|acesso|bloquead|restrit|n[ãa]o\s+(funciona|abre|recebi|chegou|entra))/i;

/** Chamado do suporte que pede troca/reposição: categoria Entrega ou assunto sobre troca, link, erro ou acesso. */
export function isReplacementRequest(t: {
  subject: string | null;
  category: string | null;
}): boolean {
  return /entrega/i.test(t.category ?? "") || REQUEST_RE.test(t.subject ?? "");
}

/** Situação do chamado → etapa da reposição. */
export function ticketStage(status: string): ReplacementStage | null {
  if (status === "open") return "pending";
  if (status === "in_progress" || status === "waiting_customer") return "in_progress";
  if (status === "closed") return "done";
  return null;
}

/** Data e horário no fuso de São Paulo: "18/11/2026 às 08:18". */
export function stageDateTime(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const time = d.toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${date} às ${time}`;
}
