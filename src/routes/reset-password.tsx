import { translateAuthError } from "@/lib/auth-errors";
import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FrancoBrand } from "@/components/franco-brand";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { hasPasswordLinkSession } from "@/lib/password-link-session";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Redefinir senha | Franco Contingência" },
      { name: "description", content: "Crie uma nova senha para sua conta Franco Contingência." },
      { property: "og:title", content: "Redefinir senha | Franco Contingência" },
      { property: "og:description", content: "Crie uma nova senha para sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const { passwordRecovery } = useAuth();
  const [recovery, setRecovery] = useState(false);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const search = new URLSearchParams(window.location.search);
    const kind = hash.get("type") ?? search.get("type");
    const fromLink =
      !hash.has("error") && !search.has("error") && (kind === "recovery" || kind === "invite");
    async function checkSession(fromEvent = false) {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();
        if (active)
          setRecovery(
            !sessionError &&
              !error &&
              !!session &&
              user?.id === session.user.id &&
              (fromLink || fromEvent || passwordRecovery || hasPasswordLinkSession(session)),
          );
      } catch {
        if (active) setRecovery(false);
      } finally {
        if (active) setChecking(false);
      }
    }
    void checkSession();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      // Run outside Auth's callback lock. Never call Auth APIs in the callback itself.
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN")
        queueMicrotask(() => {
          if (active) void checkSession(event === "PASSWORD_RECOVERY");
        });
      if (event === "SIGNED_OUT") setRecovery(false);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [passwordRecovery]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!recovery || saving) return;
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        toast.error(translateAuthError(error, "update"));
        return;
      }
      toast.success("Senha alterada com sucesso.");
      await navigate({ to: "/login" });
    } catch (error) {
      toast.error(translateAuthError(error, "update"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <main className="page-glow flex min-h-screen items-center justify-center bg-background px-5">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <FrancoBrand />
        </div>
        <div className="rounded-xl border border-border bg-surface p-8">
          <h1 className="font-display text-3xl font-semibold">Nova senha</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {checking
              ? "Verificando seu link…"
              : recovery
                ? "Escolha uma senha segura para sua conta."
                : "Não foi possível validar este link. Abra o e-mail mais recente; se ele já foi usado ou expirou, solicite outro em Esqueci minha senha."}
          </p>
          <form onSubmit={submit} className="mt-7 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">Nova senha</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={!recovery || saving}
              />
            </div>
            <Button className="w-full" disabled={!recovery || saving}>
              {saving ? "Salvando…" : "Salvar nova senha"}
            </Button>
          </form>
          {!checking && !recovery && (
            <Link to="/login" className="mt-4 block text-sm text-primary underline">
              Voltar para entrar e solicitar outro link
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
