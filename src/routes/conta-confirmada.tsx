import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CircleCheckBig } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FrancoBrand } from "@/components/franco-brand";
import { supabase } from "@/integrations/supabase/client";

/**
 * Destino do link de confirmação de e-mail do cadastro.
 * Mostra um aviso claro de sucesso antes de levar ao login, para o cliente
 * não achar que a ativação falhou ao cair direto na tela de entrar.
 */
export const Route = createFileRoute("/conta-confirmada")({
  head: () => ({
    meta: [
      { title: "Conta confirmada | Franco Contingência" },
      {
        name: "description",
        content: "Sua conta foi confirmada com sucesso. Entre para continuar.",
      },
      { property: "og:title", content: "Conta confirmada | Franco Contingência" },
      {
        property: "og:description",
        content: "Sua conta foi confirmada com sucesso. Entre para continuar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ContaConfirmada,
});

function ContaConfirmada() {
  // Se o próprio link já abriu uma sessão, o botão leva direto ao painel.
  const [hasSession, setHasSession] = useState(false);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setHasSession(Boolean(data.session)));
  }, []);

  return (
    <main className="page-glow grid min-h-screen place-items-center bg-background px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <FrancoBrand compact />
        </div>
        <div
          className="rounded-xl border border-border bg-surface p-8 text-center shadow-2xl shadow-background"
          role="status"
        >
          <div className="mx-auto mb-5 flex size-16 items-center justify-center rounded-full bg-accent text-brand-light">
            <CircleCheckBig className="size-9" />
          </div>
          <h1 className="font-display text-3xl font-semibold">Conta confirmada!</h1>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Seu e-mail foi confirmado com sucesso e sua conta já está ativa. Agora é só entrar com
            seu e-mail e a senha que você criou no cadastro.
          </p>
          <Button asChild className="mt-7 h-11 w-full">
            <Link to={hasSession ? "/dashboard" : "/login"}>
              {hasSession ? "Ir para o meu painel" : "Entrar na minha conta"}
            </Link>
          </Button>
          <p className="mt-5 text-xs text-muted-foreground">
            Guarde esta etapa: na próxima vez, entre direto pela página de login.
          </p>
        </div>
      </div>
    </main>
  );
}
