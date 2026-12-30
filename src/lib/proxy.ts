import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth-context";
import { getMyProxyCatalog, getProxyCatalog } from "@/lib/proxy.functions";

export function useProxyCatalog() {
  const { user, loading } = useAuth();
  const pub = useServerFn(getProxyCatalog);
  const mine = useServerFn(getMyProxyCatalog);
  return useQuery({
    queryKey: ["proxy-catalog", user?.id ?? "anon"],
    enabled: !loading,
    staleTime: 30_000,
    queryFn: () => (user ? mine() : pub()),
  });
}

export const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const WIZARD_STORAGE_KEY = "franco-proxy-wizard";

export function statusTone(status: string) {
  if (status === "active") return "border-success/50 text-success";
  if (["provisioning_failed", "expired", "cancelled"].includes(status))
    return "border-destructive/50 text-destructive";
  return "border-warning/50 text-warning";
}
