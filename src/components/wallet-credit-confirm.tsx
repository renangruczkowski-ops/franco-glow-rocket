import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  customer: string;
  amountLabel: string;
  environment: "production" | "sandbox";
  pending: boolean;
  /** Quando false (sandbox), o código não é pedido. */
  mfaRequired: boolean;
  /** Executa o lançamento depois que a sessão foi confirmada com o código do autenticador. */
  onConfirmed: () => Promise<void>;
};

const MAX_TRIES = 5;

/** Confirmação de lançamento de saldo com o autenticador da PRÓPRIA conta do administrador logado. */
export function WalletCreditConfirm({
  open,
  onOpenChange,
  customer,
  amountLabel,
  environment,
  pending,
  mfaRequired,
  onConfirmed,
}: Props) {
  const [adminEmail, setAdminEmail] = useState<string>("");
  const [factorId, setFactorId] = useState<string | null | undefined>(undefined);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!open) return;
    setCode("");
    setError(null);
    setFactorId(undefined);
    void (async () => {
      const { data: u, error: ue } = await supabase.auth.getUser();
      if (ue || !u.user) {
        setError("Sua sessão expirou. Entre novamente para continuar.");
        setFactorId(null);
        return;
      }
      setAdminEmail(u.user.email ?? u.user.id);
      const { data } = await supabase.auth.mfa.listFactors();
      setFactorId(data?.totp.find((f) => f.status === "verified")?.id ?? null);
    })();
  }, [open]);

  const sandbox = environment === "sandbox";
  const locked = tries >= MAX_TRIES;

  async function confirm() {
    if (!mfaRequired) {
      setBusy(true);
      try {
        await onConfirmed();
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!factorId || locked) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Digite o código do autenticador vinculado à sua conta.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: e } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: code.trim(),
      });
      if (e) {
        setTries((t) => t + 1);
        setError(
          /expired|session|jwt/i.test(e.message) && !/code/i.test(e.message)
            ? "Sua sessão expirou. Entre novamente para continuar."
            : "Código inválido ou expirado. Tente novamente.",
        );
        return;
      }
      setTries(0);
      await onConfirmed();
    } finally {
      setBusy(false);
      setCode("");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy && !pending) onOpenChange(v);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {sandbox ? "Confirmar crédito de teste" : "Confirmar lançamento em PRODUÇÃO"}
          </DialogTitle>
          <DialogDescription>
            Confira os dados e confirme com o código do seu autenticador.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Administrador</dt>
          <dd className="font-medium break-all">{adminEmail || "—"}</dd>
          <dt className="text-muted-foreground">Cliente</dt>
          <dd className="font-medium break-all">{customer}</dd>
          <dt className="text-muted-foreground">Valor</dt>
          <dd className="font-medium">{amountLabel}</dd>
          <dt className="text-muted-foreground">Ambiente</dt>
          <dd>
            <span
              className={`rounded px-2 py-0.5 text-xs font-bold ${sandbox ? "bg-warning/20 text-warning" : "bg-destructive/20 text-destructive"}`}
            >
              {sandbox ? "SANDBOX — saldo de teste" : "PRODUÇÃO — saldo real"}
            </span>
          </dd>
        </dl>
        {!mfaRequired ? (
          <p className="text-sm text-muted-foreground">
            SANDBOX — saldo e produtos fictícios. Crédito de teste não pede código; exige seu login
            com permissão financeira e fica na auditoria com seu nome e IP.
          </p>
        ) : factorId === undefined ? (
          <p className="text-sm text-muted-foreground">Verificando seu autenticador…</p>
        ) : factorId === null && !error ? (
          <p className="text-sm text-destructive" role="alert">
            Configure a autenticação em duas etapas para realizar esta operação.{" "}
            <Link to="/dashboard/seguranca" className="underline">
              Configurar na minha conta
            </Link>
          </p>
        ) : factorId ? (
          <div className="grid gap-2">
            <Label htmlFor="wallet-totp">Código do autenticador (6 dígitos)</Label>
            <Input
              id="wallet-totp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              disabled={locked}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") void confirm();
              }}
            />
            <p className="text-xs text-muted-foreground">
              Digite o código do autenticador vinculado à sua conta. Esta tela pede um código novo a
              cada lançamento; a confirmação vale por até 5 minutos na sua sessão e todo lançamento
              fica na auditoria com o seu nome.
            </p>
          </div>
        ) : null}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
            {/expirou/.test(error) && (
              <>
                {" "}
                <Link to="/login" className="underline">
                  Entrar novamente
                </Link>
              </>
            )}
          </p>
        )}
        {locked && (
          <p className="text-sm text-destructive" role="alert">
            Muitas tentativas inválidas. Feche e tente novamente mais tarde.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy || pending} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={
              mfaRequired
                ? !factorId || code.length !== 6 || busy || pending || locked
                : busy || pending
            }
            onClick={() => void confirm()}
          >
            {busy || pending
              ? "Confirmando..."
              : sandbox
                ? "Confirmar crédito de teste"
                : "Confirmar lançamento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
