import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAdminIdentity, type AdminIdentity } from "@/lib/admin-identity.functions";
import { useAuth } from "@/lib/auth-context";
import { useViewAsUserId } from "./view-mode";

const EMPTY: AdminIdentity = {
  isAdmin: false,
  isSuperAdmin: false,
  canManageRoles: false,
  label: null,
};

/** Role identity always comes from the backend; the UI never infers it from e-mail or local state. */
export function useAdminIdentity(): AdminIdentity {
  const viewAs = useViewAsUserId();
  const { user } = useAuth();
  const fetchIdentity = useServerFn(getAdminIdentity);
  const { data } = useQuery({
    queryKey: ["admin-identity", user?.id ?? "anon"],
    queryFn: () => fetchIdentity(),
    enabled: Boolean(user) && !viewAs,
    staleTime: 60_000,
  });
  return user && !viewAs ? (data ?? EMPTY) : EMPTY;
}

/** True enquanto o papel de um usuário logado ainda não foi confirmado pelo backend. */
export function useAdminIdentityPending(): boolean {
  return useAdminIdentityStatus().isPending;
}

/** Distingue "carregando", "falhou a consulta" e "confirmado sem papel" — falha nunca é tratada como negação. */
export function useAdminIdentityStatus() {
  const viewAs = useViewAsUserId();
  const { user } = useAuth();
  const fetchIdentity = useServerFn(getAdminIdentity);
  const { isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ["admin-identity", user?.id ?? "anon"],
    queryFn: () => fetchIdentity(),
    enabled: Boolean(user) && !viewAs,
    staleTime: 60_000,
  });
  return {
    isPending: Boolean(user) && !viewAs && isPending,
    isError: Boolean(user) && !viewAs && isError,
    isFetching,
    refetch,
  };
}
