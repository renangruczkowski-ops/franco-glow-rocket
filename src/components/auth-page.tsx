import { trackEvent } from "@/lib/analytics";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Chrome, LoaderCircle, LockKeyhole, Mail, Phone, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FrancoBrand } from "@/components/franco-brand";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import rocketAsset from "@/assets/franco-rocket-official.png.asset.json";
import { allowedSignupEmail, normalizeSignupPhone } from "@/lib/signup-security";
import { AuthTurnstile } from "@/components/auth-turnstile";
import { translateAuthError } from "@/lib/auth-errors";
import { useAuth } from "@/lib/auth-context";
import { resolveAuthDestination } from "@/lib/auth-destination";

export function AuthPage({ mode }: { mode: "login" | "cadastro" }) {
  const signup = mode === "cadastro";
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [form, setForm] = useState({ username: "", email: "", phone: "", password: "" });
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendCount, setResendCount] = useState(0);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent" | "error" | "limit">(
    "idle",
  );
  const RESEND_LIMIT = 3;
  const siteKey = import.meta.env["VITE_TURNSTILE_SITE_KEY"] || "";
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const resetCaptcha = () => {
    setCaptchaToken("");
    setCaptchaReset((v) => v + 1);
  };

  async function resendConfirmation() {
    if (!sentTo || resendState === "sending" || resendCount >= RESEND_LIMIT) return;
    if (siteKey && !captchaToken) {
      toast.error("Conclua a verificação contra robôs.");
      return;
    }
    setResendState("sending");
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: sentTo,
      options: {
        ...(captchaToken ? { captchaToken } : {}),
        emailRedirectTo: `${window.location.origin}/conta-confirmada`,
      },
    });
    resetCaptcha();
    if (error) {
      setResendState("error");
      toast.error(translateAuthError(error, "signup"));
      return;
    }
    const next = resendCount + 1;
    setResendCount(next);
    setResendState(next >= RESEND_LIMIT ? "limit" : "sent");
    toast.success("Reenviamos o link de confirmação.");
  }

  function authenticatedDestination() {
    // A retomada do checkout de BMs também fica no localStorage: a confirmação de e-mail abre outra aba.
    let resume: string | null = null;
    try {
      const raw = window.localStorage.getItem("franco-bm-checkout-resume");
      const parsed = raw ? (JSON.parse(raw) as { path?: string; at?: number }) : null;
      if (parsed?.path && parsed.at && Date.now() - parsed.at < 24 * 3600 * 1000)
        resume = parsed.path;
    } catch {
      /* ignora */
    }
    window.localStorage.removeItem("franco-bm-checkout-resume");
    const intended = window.sessionStorage.getItem("franco-login-destination") ?? resume;
    window.sessionStorage.removeItem("franco-login-destination");
    return resolveAuthDestination(intended);
  }

  useEffect(() => {
    if (signup || authLoading || !user || loading || mfaFactorId) return;
    if (window.sessionStorage.getItem("franco-login-destination")) {
      void navigate({ to: authenticatedDestination(), replace: true });
    }
  }, [signup, authLoading, user, loading, mfaFactorId, navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (siteKey && !captchaToken) {
      toast.error("Conclua a verificação contra robôs.");
      return;
    }
    setLoading(true);
    try {
      if (resetMode) {
        const { error } = await supabase.auth.resetPasswordForEmail(form.email, {
          ...(captchaToken ? { captchaToken } : {}),
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("Enviamos o link de recuperação para seu e-mail.");
        setResetMode(false);
      } else if (signup) {
        if (!allowedSignupEmail(form.email)) {
          toast.error("Use um e-mail Gmail, Outlook ou iCloud.");
          return;
        }
        const phone = normalizeSignupPhone(form.phone);
        if (!phone) {
          toast.error("Informe um celular válido com DDD.");
          return;
        }
        const meta = { username: form.username.trim(), phone };
        const { data, error } = await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            ...(captchaToken ? { captchaToken } : {}),
            emailRedirectTo: `${window.location.origin}/conta-confirmada`,
            data: meta,
          },
        });
        if (error) throw error;
        if (data.session && data.user) {
          trackEvent("signup");
          await navigate({ to: "/dashboard/completar-cadastro", replace: true });
        } else {
          setSentTo(form.email);
          window.scrollTo({ top: 0 });
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: form.email,
          password: form.password,
          options: { ...(captchaToken ? { captchaToken } : {}) },
        });
        if (error) throw error;
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal?.nextLevel === "aal2" && aal.nextLevel !== aal.currentLevel) {
          const { data: factors } = await supabase.auth.mfa.listFactors();
          const totp = factors?.totp?.find((factor) => factor.status === "verified");
          if (totp) {
            setMfaFactorId(totp.id);
            toast.message("Informe o código do seu autenticador.");
            return;
          }
        }
        trackEvent("login");
        await navigate({ to: authenticatedDestination(), replace: true });
      }
    } catch (error) {
      toast.error(translateAuthError(error, resetMode ? "reset" : signup ? "signup" : "login"));
    } finally {
      resetCaptcha();
      setLoading(false);
    }
  }

  async function verifyMfa(event: FormEvent) {
    event.preventDefault();
    if (!mfaFactorId) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaFactorId,
        code: mfaCode.trim(),
      });
      if (error) throw error;
      await navigate({ to: authenticatedDestination(), replace: true });
    } catch (error) {
      toast.error(translateAuthError(error, "mfa"));
    } finally {
      setLoading(false);
    }
  }

  async function googleSignIn() {
    setLoading(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
      extraParams: { prompt: "select_account" },
    });
    if (result.error) {
      toast.error(translateAuthError(result.error, "oauth"));
      setLoading(false);
      return;
    }
    if (!result.redirected) await navigate({ to: authenticatedDestination(), replace: true });
  }

  const field = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  return (
    <main className="page-glow grid min-h-screen bg-background lg:grid-cols-[1.05fr_.95fr]">
      <section className="relative hidden min-h-screen overflow-hidden border-r border-border p-12 lg:flex lg:flex-col lg:justify-between">
        <FrancoBrand />
        <div className="relative z-10 max-w-xl">
          <p className="mb-5 text-sm font-semibold uppercase text-brand-light">
            Marketplace Franco
          </p>
          <h1 className="font-display text-5xl font-semibold leading-[1.05]">
            Ativos prontos. <span className="brand-text">Operação sem parar.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-muted-foreground">
            Acesse sua conta para finalizar pedidos com segurança.
          </p>
        </div>
        <p className="text-sm text-muted-foreground">© 2026 Franco Contingência</p>
        <img
          src={rocketAsset.url}
          alt=""
          aria-hidden="true"
          className="absolute -bottom-20 -right-16 w-96 opacity-[0.08]"
        />
      </section>
      <section className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-10 flex items-center justify-between lg:hidden">
            <FrancoBrand compact />
            <Button asChild variant="ghost" size="icon">
              <Link to="/" aria-label="Voltar">
                <ArrowLeft />
              </Link>
            </Button>
          </div>
          <div className="rounded-xl border border-border bg-surface p-6 shadow-2xl shadow-background sm:p-9">
            <div className="mb-7">
              <p className="mb-2 text-sm font-semibold text-brand-light">
                {resetMode ? "Recuperar acesso" : signup ? "Comece agora" : "Bem-vindo de volta"}
              </p>
              <h2 className="font-display text-3xl font-semibold">
                {resetMode ? "Redefina sua senha" : signup ? "Crie sua conta" : "Acesse sua conta"}
              </h2>
            </div>
            {sentTo ? (
              <div className="space-y-5 text-center" role="status">
                <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent text-brand-light">
                  <Mail className="size-7" />
                </div>
                <h3 className="font-display text-2xl font-semibold">Confirme seu e-mail</h3>
                <p className="text-sm leading-6 text-muted-foreground">
                  Enviamos um link de confirmação para{" "}
                  <strong className="break-all text-foreground">{sentTo}</strong>. Abra o link para
                  ativar sua conta e entrar.
                </p>
                <p className="text-xs text-muted-foreground">
                  Não chegou? Confira a caixa de spam ou promoções.
                </p>
                {resendState === "sent" && (
                  <p className="text-xs font-medium text-brand-light">
                    Link reenviado com sucesso para o mesmo e-mail.
                  </p>
                )}
                {resendState === "error" && (
                  <p className="text-xs font-medium text-destructive">
                    Não foi possível reenviar agora. Tente novamente em instantes.
                  </p>
                )}
                {resendState === "limit" && (
                  <p className="text-xs font-medium text-destructive">
                    Limite de reenvios atingido. Aguarde alguns minutos ou use outro e-mail.
                  </p>
                )}
                {siteKey && (
                  <AuthTurnstile
                    siteKey={siteKey}
                    onToken={setCaptchaToken}
                    resetKey={captchaReset}
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  onClick={() => void resendConfirmation()}
                  disabled={resendState === "sending" || resendCount >= RESEND_LIMIT}
                >
                  {resendState === "sending" && <LoaderCircle className="animate-spin" />}
                  Reenviar link de confirmação
                  {resendCount > 0 && resendCount < RESEND_LIMIT
                    ? ` (${RESEND_LIMIT - resendCount} restante${RESEND_LIMIT - resendCount > 1 ? "s" : ""})`
                    : ""}
                </Button>
                <Button asChild className="h-11 w-full">
                  <Link to="/login">Ir para o login</Link>
                </Button>
                <button
                  type="button"
                  className="text-sm font-medium text-brand-light hover:underline"
                  onClick={() => {
                    setSentTo(null);
                    setResendCount(0);
                    setResendState("idle");
                  }}
                >
                  Usar outro e-mail
                </button>
              </div>
            ) : mfaFactorId ? (
              <form className="space-y-4" onSubmit={verifyMfa}>
                <p className="text-sm text-muted-foreground">
                  Informe o código de 6 dígitos do seu aplicativo autenticador para concluir o
                  acesso.
                </p>
                <div className="space-y-2">
                  <Label htmlFor="mfa-code">Código do autenticador</Label>
                  <Input
                    id="mfa-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="h-11 bg-background-secondary tracking-[0.4em]"
                  />
                </div>
                <Button
                  type="submit"
                  className="h-11 w-full"
                  disabled={loading || mfaCode.length < 6}
                >
                  {loading && <LoaderCircle className="animate-spin" />}Confirmar código
                </Button>
                <button
                  type="button"
                  className="w-full text-center text-sm font-semibold text-brand-light"
                  onClick={() => {
                    setMfaFactorId(null);
                    setMfaCode("");
                    void supabase.auth.signOut();
                  }}
                >
                  Cancelar
                </button>
              </form>
            ) : (
              <>
                {!signup && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="mb-6 h-11 w-full"
                      onClick={() => void googleSignIn()}
                      disabled={loading}
                    >
                      <Chrome /> Continuar com Google
                    </Button>
                    <div className="mb-6 flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="h-px flex-1 bg-border" />
                      ou use seu e-mail
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  </>
                )}
                <form className="space-y-4" onSubmit={submit}>
                  {signup && (
                    <>
                      <div className="space-y-2">
                        <Label htmlFor="usuario">Usuário</Label>
                        <div className="relative">
                          <User className="absolute left-3 top-3 size-4 text-muted-foreground" />
                          <Input
                            id="usuario"
                            required
                            minLength={3}
                            maxLength={30}
                            pattern="[a-zA-Z0-9._]+"
                            value={form.username}
                            onChange={(e) => field("username", e.target.value)}
                            placeholder="seuusuario"
                            className="h-11 bg-background-secondary pl-10"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="celular">Celular</Label>
                        <div className="relative">
                          <Phone className="absolute left-3 top-3 size-4 text-muted-foreground" />
                          <Input
                            id="celular"
                            type="tel"
                            required
                            minLength={8}
                            maxLength={24}
                            value={form.phone}
                            onChange={(e) => field("phone", e.target.value)}
                            placeholder="(11) 99999-9999"
                            className="h-11 bg-background-secondary pl-10"
                          />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Confirme seu e-mail e celular. CPF será solicitado somente antes da compra.
                      </p>
                    </>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="email">E-mail</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-3 size-4 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        required
                        value={form.email}
                        onChange={(e) => field("email", e.target.value)}
                        placeholder={signup ? "voce@gmail.com" : "seu e-mail"}
                        className="h-11 bg-background-secondary pl-10"
                      />
                    </div>
                  </div>
                  {!resetMode && (
                    <div className="space-y-2">
                      <div className="flex justify-between">
                        <Label htmlFor="senha">Senha</Label>
                        {!signup && (
                          <button
                            type="button"
                            onClick={() => setResetMode(true)}
                            className="text-xs font-semibold text-brand-light hover:text-brand-magenta"
                          >
                            Esqueci minha senha
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <LockKeyhole className="absolute left-3 top-3 size-4 text-muted-foreground" />
                        <Input
                          id="senha"
                          type="password"
                          required
                          minLength={8}
                          value={form.password}
                          onChange={(e) => field("password", e.target.value)}
                          placeholder="Mínimo de 8 caracteres"
                          className="h-11 bg-background-secondary pl-10"
                        />
                      </div>
                    </div>
                  )}
                  {siteKey && (
                    <AuthTurnstile
                      siteKey={siteKey}
                      onToken={setCaptchaToken}
                      resetKey={captchaReset}
                    />
                  )}
                  <Button
                    type="submit"
                    className="h-11 w-full"
                    disabled={loading || Boolean(siteKey && !captchaToken)}
                  >
                    {loading && <LoaderCircle className="animate-spin" />}
                    {resetMode ? "Enviar link" : signup ? "Criar minha conta" : "Entrar"}
                  </Button>
                </form>
                {resetMode ? (
                  <button
                    onClick={() => setResetMode(false)}
                    className="mt-6 w-full text-center text-sm font-semibold text-brand-light"
                  >
                    Voltar para entrar
                  </button>
                ) : (
                  <p className="mt-7 text-center text-sm text-muted-foreground">
                    {signup ? "Já possui uma conta? " : "Ainda não tem uma conta? "}
                    <Link
                      to={signup ? "/login" : "/cadastro"}
                      className="font-semibold text-brand-light hover:text-brand-magenta"
                    >
                      {signup ? "Entrar" : "Cadastre-se"}
                    </Link>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
