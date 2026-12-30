/** Atualização automática leve da conversa de suporte. */
export const SUPPORT_POLL_MS = 10_000;

/**
 * Opções do React Query para a conversa: consulta a cada ~10s só enquanto
 * o chamado aberto estiver na tela. Com a aba escondida o React Query pausa
 * sozinho (refetchIntervalInBackground: false); ao fechar a conversa, para.
 */
export function supportLiveOptions(active: boolean) {
  return {
    refetchInterval: active ? SUPPORT_POLL_MS : (false as const),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: active,
  };
}

export function formatUpdatedAt(timestamp: number) {
  if (!timestamp) return "";
  return new Date(timestamp).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
