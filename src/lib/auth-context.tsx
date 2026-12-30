import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { maskEmail, recordSecurityActivity } from "@/lib/security-activity";
import { readViewAsUserId } from "./view-mode";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  passwordRecovery: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  passwordRecovery: false,
  signOut: async () => undefined,
});

/**
 * Cria o perfil apenas quando ele ainda não existe.
 * Nunca sobrescreve dados já salvos pelo cliente (celular, username, CPF):
 * o upsert anterior apagava o celular a cada carregamento de página.
 */
async function ensureProfile(user: User) {
  if (readViewAsUserId()) return;
  const metadata = user.user_metadata ?? {};
  const username =
    typeof metadata["username"] === "string" ? metadata["username"] : user.email?.split("@")[0];
  const phone = typeof metadata["phone"] === "string" ? metadata["phone"] : "";
  if (!username || !user.email) return;
  const { data: existing } = await supabase
    .from("profiles")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (existing) return;
  await supabase.from("profiles").insert({ user_id: user.id, username, email: user.email, phone });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [recoveryUserId, setRecoveryUserId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const loggedSession = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        !active ||
        ![
          "INITIAL_SESSION",
          "TOKEN_REFRESHED",
          "SIGNED_IN",
          "SIGNED_OUT",
          "USER_UPDATED",
          "PASSWORD_RECOVERY",
        ].includes(event)
      )
        return;
      if (event === "PASSWORD_RECOVERY") setRecoveryUserId(session?.user.id ?? null);
      else if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "USER_UPDATED")
        setRecoveryUserId(null);
      authEventReceived = true;
      setUser(session?.user ?? null);
      setLoading(false);
      if (session?.user) {
        if (event !== "TOKEN_REFRESHED") void ensureProfile(session.user);
        if (
          !readViewAsUserId() &&
          event === "SIGNED_IN" &&
          loggedSession.current !== session.user.id
        ) {
          loggedSession.current = session.user.id;
          void recordSecurityActivity({
            userId: session.user.id,
            eventType: "login",
            summary: `Entrada na conta (${maskEmail(session.user.email)})`,
          });
        }
        if (!readViewAsUserId() && event === "USER_UPDATED") {
          void recordSecurityActivity({
            userId: session.user.id,
            eventType: "password_change",
            summary: "Dados de acesso atualizados",
            status: "info",
          });
        }
      } else if (event === "SIGNED_OUT") {
        // Limpa imediatamente os dados privados em cache ao sair da conta.
        loggedSession.current = null;
        queryClient.clear();
      }
    });
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active || authEventReceived) return;
        setUser(data.user ?? null);
        if (data.user) void ensureProfile(data.user);
        setLoading(false);
      })
      .catch(() => {
        if (active && !authEventReceived) setLoading(false);
      });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  const value = useMemo(
    () => ({
      user,
      loading,
      passwordRecovery: !!user && recoveryUserId === user.id,
      signOut: async () => {
        if (readViewAsUserId()) return;
        if (user)
          await recordSecurityActivity({
            userId: user.id,
            eventType: "logout",
            summary: "Saída da conta",
          });
        await supabase.auth.signOut();
        setUser(null);
        queryClient.clear();
      },
    }),
    [user, loading, recoveryUserId, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
