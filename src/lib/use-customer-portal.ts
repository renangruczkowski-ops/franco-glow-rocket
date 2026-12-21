import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCustomerPortal, getCustomerPortalView } from "@/lib/dashboard.functions";
import { supportLiveOptions } from "@/lib/support-live";
import { useViewAsUserId } from "@/lib/view-mode";

/** `live`: atualiza sozinho (~10s) enquanto uma conversa de suporte aberta está na tela. */
export function useCustomerPortal(enabled = true, live = false) {
  const fetchPortal = useServerFn(getCustomerPortal);
  const fetchView = useServerFn(getCustomerPortalView);
  // Modo visualização do Admin: mostra o painel do cliente escolhido, só com leitura.
  const viewAs = useViewAsUserId();
  return useQuery({
    queryKey: viewAs ? ["customer-portal-view", viewAs] : ["customer-portal"],
    queryFn: () => (viewAs ? fetchView({ data: { userId: viewAs } }) : fetchPortal()),
    enabled,
    staleTime: 30_000,
    ...(live && !viewAs ? supportLiveOptions(true) : {}),
  });
}
