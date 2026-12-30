import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, MessageSquare, Plus, ShieldCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useAuth } from "@/lib/auth-context";
import { getSmsAccount } from "@/lib/sms-brasil.functions";
import { money, statusLabels, type SmsStatus } from "@/lib/sms-brasil/domain";

export function useSmsAccount() {
  const { user } = useAuth();
  const get = useServerFn(getSmsAccount);
  return useQuery({
    queryKey: ["sms-account", user?.id],
    queryFn: () => get(),
    enabled: Boolean(user),
    retry: false,
    refetchOnWindowFocus: true,
  });
}
export function SmsFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="sms-theme min-h-screen bg-background text-foreground">
      <SiteHeader />
      <div className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 lg:px-8">
          <Link to="/sms" className="flex items-center gap-2 font-bold">
            <MessageSquare className="size-5 text-primary" />
            SMS BRASIL <span className="text-xs text-muted-foreground">/ FRANCO</span>
          </Link>
          <nav className="flex items-center gap-5 text-sm" aria-label="Navegação SMS">
            <Link
              to="/sms"
              activeOptions={{ exact: true }}
              activeProps={{ className: "text-primary" }}
            >
              Serviços
            </Link>
            <Link to="/sms/ativacoes" activeProps={{ className: "text-primary" }}>
              Minhas ativações
            </Link>
          </nav>
        </div>
      </div>
      {children}
      <SiteFooter />
    </div>
  );
}
export function WalletStrip() {
  const { user } = useAuth();
  const account = useSmsAccount();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-5">
      <div className="flex items-center gap-3">
        <Wallet className="size-5 text-sms-secondary" />
        <div>
          <p className="text-xs text-muted-foreground">
            Saldo real registrado · compras SMS indisponíveis
          </p>
          <p className="font-bold">
            {user
              ? account.isPending
                ? "Consultando…"
                : account.error
                  ? "Saldo indisponível"
                  : money(account.data?.balanceCents ?? 0)
              : "Entre para consultar seu saldo"}
          </p>
        </div>
      </div>
      <Button asChild variant="outline" className="h-11">
        <Link to={user ? "/dashboard/carteira" : "/login"}>
          <Plus />
          Carteira Franco
        </Link>
      </Button>
    </div>
  );
}
export function SmsLogin() {
  const navigate = useNavigate();
  return (
    <section className="mx-auto max-w-xl px-5 py-24 text-center">
      <ShieldCheck className="mx-auto size-12 text-sms-secondary" />
      <h1 className="mt-6 text-3xl font-bold">Suas ativações são privadas</h1>
      <p className="mt-3 text-muted-foreground">
        Entre na sua conta Franco para consultar números, códigos e histórico.
      </p>
      <Button
        className="mt-6 h-11"
        onClick={() => {
          window.sessionStorage.setItem("franco-login-destination", window.location.pathname);
          void navigate({ to: "/login" });
        }}
      >
        Entrar na minha conta
      </Button>
    </section>
  );
}
export function StatusBadge({ status }: { status: SmsStatus }) {
  const tone =
    status === "received" || status === "finished"
      ? "text-success bg-success/10"
      : status === "awaiting" || status === "preparing"
        ? "text-sms-secondary bg-sms-secondary/10"
        : status === "review" || status === "failed"
          ? "text-warning bg-warning/10"
          : "text-muted-foreground bg-muted";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {statusLabels[status]}
    </span>
  );
}
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  useEffect(() => {
    setCopied(false);
    setCopyError(false);
  }, [value]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <>
      <Button
        variant="outline"
        size="icon"
        className="h-11 w-11"
        aria-label={copied ? "Copiado" : label}
        title={label}
        onClick={async () => {
          setCopyError(false);
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            toast.success("Copiado.");
          } catch {
            setCopied(false);
            setCopyError(true);
            toast.error("Não foi possível copiar.");
          }
        }}
      >
        {copied ? <Check className="text-success" /> : <Copy />}
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied
          ? "Conteúdo copiado."
          : copyError
            ? "Não foi possível copiar. Tente novamente."
            : ""}
      </span>
    </>
  );
}
export function SmsError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className="border-l-2 border-warning bg-warning/5 p-5">
      <p className="text-sm">{message}</p>
      {retry && (
        <Button onClick={retry} variant="outline" className="mt-3">
          Tentar novamente
        </Button>
      )}
    </div>
  );
}
