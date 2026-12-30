/** Mensagens que o servidor usa ao negar acesso (admin() e verificação em duas etapas). */
const DENIED = [
  "Acesso restrito.",
  "Você não tem permissão para esta ação.",
  "Verificação em duas etapas obrigatória para esta ação.",
  "Somente Super Admin.",
  "Apenas Super Admin pode configurar o webhook do Notion.",
];

/** Distingue acesso negado de falha de consulta; erro desconhecido nunca é tratado como acesso negado. */
export function isAccessDenied(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return DENIED.some((m) => message.includes(m));
}
