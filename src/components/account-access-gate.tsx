import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { LockKeyhole, MessageCircle, RefreshCw, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { platformLinks } from "@/lib/platform-links";
import { BLOCKED_ACCOUNT_MESSAGE } from "@/lib/account-verification";

export function AccountAccessGate({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const status = useQuery({
    queryKey: ["account-access", user?.id],
    enabled: Boolean(user && !loading),
    queryFn: async () => {
      if (!user) return null;
      const result = await supabase
        .from("profiles")
        .select("account_status")
        .eq("user_id", user.id)
        .single();
      if (result.error) throw result.error;
      return result.data.account_status;
    },
    staleTime: 0,
    refetchInterval: 30_000,
    retry: 1,
  });
  const contact = useQuery({
    queryKey: ["blocked-account-contact"],
    enabled: status.data === "blocked",
    queryFn: async () => {
      const result = await supabase
        .from("site_settings")
        .select("value")
        .eq("key", "support.whatsapp")
        .maybeSingle();
      const value = result.data?.value;
      return typeof value === "string" && /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(value)
        ? value
        : platformLinks.whatsapp;
    },
  });
  // Public pages must render during SSR/auth initialization. Private route shells
  // retain their own session guards; known accounts still fail closed below.
  if (!user) return <>{children}</>;
  if (loading || status.isPending)
    return (
      <main
        role="status"
        aria-label="Confirmando acesso"
        className="grid min-h-screen place-items-center bg-background text-foreground"
      >
        <p className="text-sm text-muted-foreground">Confirmando acesso…</p>
      </main>
    );
  if (!status.isError && status.data !== "blocked") return <>{children}</>;
  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 text-foreground">
      <div role="alert" className="max-w-md text-center">
        <LockKeyhole className="mx-auto size-10 text-destructive" />
        <h1 className="mt-5 text-2xl font-semibold">
          {status.isError ? "Não foi possível confirmar seu acesso" : "Conta bloqueada"}
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {status.isError
            ? "Tente novamente para conferir a situação da sua conta."
            : BLOCKED_ACCOUNT_MESSAGE}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {status.isError ? (
            <Button
              variant="outline"
              disabled={status.isFetching}
              onClick={() => void status.refetch()}
            >
              <RefreshCw className="size-4" />
              Tentar novamente
            </Button>
          ) : (
            <Button asChild>
              <a
                href={contact.data ?? platformLinks.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle className="size-4" />
                Canal de atendimento
              </a>
            </Button>
          )}
          <Button variant="outline" onClick={() => void signOut()}>
            <LogOut className="size-4" />
            Sair da conta
          </Button>
        </div>
      </div>
    </main>
  );
}
