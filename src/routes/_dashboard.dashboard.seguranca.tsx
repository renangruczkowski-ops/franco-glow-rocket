import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { supabase } from "@/integrations/supabase/client";
import { recordSecurityActivity } from "@/lib/security-activity";
import { useCustomerPortal } from "@/lib/use-customer-portal";

export const Route = createFileRoute("/_dashboard/dashboard/seguranca")({
  head: () => ({
    meta: [
      { title: "Segurança | Franco Contingência" },
      { name: "description", content: "Senha, sessões e atividades da sua conta." },
      { property: "og:title", content: "Segurança | Franco Contingência" },
      { property: "og:description", content: "Proteja sua conta Franco." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SecurityPage,
});

function SecurityPage() {
  const { data, isLoading } = useCustomerPortal();
  const [password, setPassword] = useState("");
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [verified, setVerified] = useState(false);

  /** Registra o evento apenas com resumo seguro, sem código, token ou IP. */
  async function logEvent(eventType: "session" | "mfa" | "password_change", summary: string) {
    const userId = data?.profile?.user_id;
    if (!userId) return;
    await recordSecurityActivity({ userId, eventType, summary });
  }

  async function refreshFactors() {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    setVerified(Boolean(factors?.totp.some((factor) => factor.status === "verified")));
  }

  useEffect(() => {
    void refreshFactors();
  }, []);

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      toast.error(error.message);
      return;
    }
    setPassword("");
    toast.success("Senha alterada com sucesso.");
  }

  async function signOutOthers() {
    const { error } = await supabase.auth.signOut({ scope: "others" });
    if (error) {
      toast.error(error.message);
      return;
    }
    await logEvent("session", "Outras sessões foram encerradas");
    toast.success("Outras sessões foram encerradas.");
  }

  async function startMfa() {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const factor of factors?.totp.filter((item) => item.status !== "verified") ?? []) {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
    const { data: enrollment, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `Franco Contingência ${Date.now()}`,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setFactorId(enrollment.id);
    setQrCode(enrollment.totp.qr_code);
    setSecret(enrollment.totp.secret);
  }

  async function verifyMfa(event: FormEvent) {
    event.preventDefault();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: verifyCode });
    if (error) {
      toast.error("Código inválido. Confira o autenticador.");
      return;
    }
    setVerified(true);
    setFactorId("");
    setQrCode("");
    setVerifyCode("");
    await logEvent("mfa", "Verificação em duas etapas ativada");
    toast.success("Verificação em duas etapas ativada. Guarde a chave secreta.");
  }

  async function removeMfa() {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const factor of factors?.totp ?? []) {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
      if (error) {
        toast.error(error.message);
        return;
      }
    }
    setSecret("");
    setQrCode("");
    setFactorId("");
    await refreshFactors();
    await logEvent("mfa", "Autenticador removido");
    toast.success("Autenticador removido. Configure um novo agora.");
  }

  function copySecret() {
    void navigator.clipboard.writeText(secret).then(
      () => toast.success("Chave secreta copiada."),
      () => toast.error("Copie a chave manualmente."),
    );
  }

  if (isLoading || !data) return <Skeleton className="h-[60vh]" />;

  const secretBlock = secret ? (
    <div className="mt-5 rounded-md border border-border bg-card p-4">
      <p className="text-sm font-medium">Chave secreta — guarde em local seguro</p>
      <p className="mt-2 break-all font-mono text-sm text-brand-light">{secret}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        Com esta chave você reconfigura o autenticador em qualquer aparelho, mesmo se perder o
        celular.
      </p>
      <Button type="button" variant="outline" size="sm" className="mt-3" onClick={copySecret}>
        Copiar chave
      </Button>
    </div>
  ) : null;

  return (
    <>
      <DashboardPageHeader
        title="Segurança"
        description="Controle sua senha, sessões e atividades importantes."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-xl font-semibold">Alterar senha</h2>
          <form onSubmit={changePassword} className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="security-password">Nova senha</Label>
              <Input
                id="security-password"
                type="password"
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
            <Button type="submit">Atualizar senha</Button>
          </form>
        </section>
        <section className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-xl font-semibold">Sessões</h2>
          <p className="mt-3 text-sm text-muted-foreground">
            Sua sessão atual permanece ativa. Você pode encerrar todas as outras sessões com
            segurança.
          </p>
          <Button variant="outline" className="mt-5" onClick={() => void signOutOthers()}>
            Encerrar outras sessões
          </Button>
        </section>
        <section className="rounded-lg border border-border bg-surface p-6 xl:col-span-2">
          <h2 className="font-display text-xl font-semibold">Verificação em duas etapas</h2>
          {verified ? (
            <>
              <p className="mt-3 text-sm font-medium text-success">
                Autenticador ativo nesta conta.
              </p>
              {secretBlock}
              <div className="mt-5 rounded-md border border-border bg-card p-4">
                <p className="text-sm font-medium">Recuperação de acesso</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Perdeu o aparelho ou a chave? Entre com e-mail e senha (ou recupere a senha por
                  e-mail), remova o autenticador atual aqui e configure um novo — a chave nova
                  aparece na hora para você salvar.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => void removeMfa()}
                >
                  Remover autenticador e gerar novo
                </Button>
              </div>
            </>
          ) : qrCode ? (
            <>
              <form
                onSubmit={verifyMfa}
                className="mt-5 grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center"
              >
                <img
                  src={qrCode}
                  alt="Código QR para configurar o aplicativo autenticador"
                  className="size-44 rounded-md bg-card p-2"
                />
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Leia o código com seu aplicativo autenticador ou digite a chave secreta abaixo,
                    e informe o código de seis dígitos.
                  </p>
                  <Label htmlFor="mfa-code">Código do autenticador</Label>
                  <Input
                    id="mfa-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    minLength={6}
                    maxLength={6}
                    value={verifyCode}
                    onChange={(event) => setVerifyCode(event.target.value.replace(/\D/g, ""))}
                    required
                  />
                  <Button type="submit">Confirmar e ativar</Button>
                </div>
              </form>
              {secretBlock}
            </>
          ) : (
            <>
              <p className="mt-3 text-sm text-muted-foreground">
                Use um aplicativo autenticador. Esta proteção é obrigatória para qualquer acesso
                administrativo.
              </p>
              <Button variant="outline" className="mt-5" onClick={() => void startMfa()}>
                Configurar autenticador
              </Button>
            </>
          )}
        </section>
      </div>
      <section className="mt-6">
        <h2 className="mb-4 font-display text-xl font-semibold">Atividades da conta</h2>
        {data.activities.length === 0 ? (
          <DashboardEmpty
            title="Nenhuma atividade registrada"
            description="Novos logins e alterações importantes aparecerão aqui quando o monitoramento estiver ativo."
          />
        ) : (
          <div className="space-y-3">
            {data.activities.map((item) => (
              <div key={item.id} className="rounded-lg border border-border bg-surface p-5">
                <div className="flex justify-between gap-4">
                  <p className="font-medium">{item.summary}</p>
                  <span className="text-xs text-muted-foreground">
                    {new Date(item.created_at).toLocaleString("pt-BR")}
                  </span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {[item.user_agent, item.approximate_location, item.masked_ip]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
