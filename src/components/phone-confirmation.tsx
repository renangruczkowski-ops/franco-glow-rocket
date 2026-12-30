import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeSignupPhone, verifiedPhone } from "@/lib/signup-security";

export function PhoneConfirmation() {
  const [phone, setPhone] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [nextSend, setNextSend] = useState(0);
  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      setConfirmed(verifiedPhone(data.user));
      const existing = data.user?.phone || data.user?.user_metadata?.["phone"];
      if (typeof existing === "string")
        setPhone(data.user?.phone ? "+" + existing.replace(/^\+/, "") : existing);
    });
  }, []);
  async function send() {
    const normalized = normalizeSignupPhone(phone);
    if (!normalized || busy || Date.now() < nextSend) {
      setMessage("Confira o número e aguarde antes de reenviar.");
      return;
    }
    setBusy(true);
    setMessage("");
    setNextSend(Date.now() + 60_000);
    try {
      const { error } = await supabase.auth.updateUser({ phone: normalized });
      if (error) throw error;
      setTarget(normalized);
      setCode("");
      setMessage("Se o envio estiver configurado, informe o código recebido no celular.");
    } catch {
      setMessage(
        "Não foi possível enviar o código. Tente novamente mais tarde ou fale com o suporte.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    if (!target || !/^\d{6}$/.test(code) || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: target,
        token: code,
        type: "phone_change",
      });
      setCode("");
      if (error) throw error;
      const { data, error: readError } = await supabase.auth.getUser();
      if (
        readError ||
        !verifiedPhone(data.user) ||
        data.user?.phone?.replace(/^\+/, "") !== target.replace(/^\+/, "")
      )
        throw Error();
      setConfirmed(true);
      setTarget(null);
      setMessage("Celular confirmado.");
    } catch {
      setCode("");
      setMessage("Código inválido ou expirado. Solicite outro se necessário.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface p-5">
      <h2 className="font-medium">Confirmação do celular</h2>
      {confirmed ? (
        <p className="text-sm text-success">Celular confirmado</p>
      ) : (
        <>
          <Label htmlFor="security-phone">Celular com DDD</Label>
          <Input
            id="security-phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setTarget(null);
              setCode("");
            }}
            maxLength={24}
          />
          <Button type="button" variant="outline" disabled={busy} onClick={() => void send()}>
            Enviar código
          </Button>
          {target && (
            <>
              <Label htmlFor="security-code">Código recebido</Label>
              <Input
                id="security-code"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
              <Button
                type="button"
                disabled={busy || code.length !== 6}
                onClick={() => void verify()}
              >
                Confirmar código
              </Button>
            </>
          )}
        </>
      )}
      <p role="status" className="text-sm text-muted-foreground">
        {message}
      </p>
    </section>
  );
}
