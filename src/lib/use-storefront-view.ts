import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getStorefrontCustomerView } from "./storefront-view.functions";
import { useViewAsUserId } from "./view-mode";
import { useAuth } from "./auth-context";
export function useStorefrontView() {
  const id = useViewAsUserId();
  const { user, loading } = useAuth();
  const read = useServerFn(getStorefrontCustomerView);
  return useQuery({
    queryKey: ["storefront-customer-view", id],
    queryFn: () =>
      id ? read({ data: { userId: id } }) : Promise.reject(new Error("Visualização ausente")),
    enabled: Boolean(id && user && !loading),
    staleTime: 0,
    retry: false,
  });
}
