import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Loader2, LockKeyhole, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getWalletTopupAccess } from "@/lib/wallet-topup-access.functions";

/** Primeira recarga só com liberação do atendimento; quem já recarregou vê as opções normalmente. */
export function WalletTopupGate({ children }: { children: ReactNode }) {
  const fetchAccess = useServerFn(getWalletTopupAccess);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet-topup-access"],
    queryFn: () => fetchAccess(),
    staleTime: 0,
  });
  if (isLoading)
    return (
      <div className="flex h-24 items-center justify-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  if (isError)
    return (
      <div className="space-y-2 text-center text-sm text-muted-foreground">
        <p>Não foi possível verificar sua recarga agora.</p>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  if (data?.allowed) return <>{children}</>;
  return (
    <div className="rounded-lg border border-primary/40 bg-primary/10 p-5 text-center">
      <LockKeyhole className="mx-auto size-7 text-primary" />
      <p className="mt-2 font-semibold">Peça a liberação da sua primeira recarga</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Para sua segurança, a primeira recarga de saldo é liberada pelo atendimento. Depois disso,
        você recarrega quando quiser, sem pedir de novo.
      </p>
      <Button asChild className="mt-4 w-full">
        <Link to="/dashboard/suporte">
          <MessageCircle />
          Pedir liberação ao atendimento
        </Link>
      </Button>
    </div>
  );
}
