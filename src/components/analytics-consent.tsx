import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { browserOptOut, getConsent, setConsent, trackPageView } from "@/lib/analytics";

/** Aviso de analytics opcional. Loja, login e checkout funcionam igual com ou sem aceite. */
export function AnalyticsConsent() {
  const [open, setOpen] = useState(false);
  const [optOut, setOptOut] = useState(false);
  useEffect(() => {
    setOptOut(browserOptOut());
    if (getConsent() === null) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener("franco:open-consent", reopen);
    return () => window.removeEventListener("franco:open-consent", reopen);
  }, []);
  if (!open) return null;
  const choose = (v: "granted" | "denied") => {
    setConsent(v);
    setOpen(false);
    if (v === "granted") trackPageView(window.location.pathname);
  };
  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Preferências de analytics"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-2xl rounded-lg border border-border bg-surface p-4 shadow-lg sm:p-5"
    >
      <p className="text-sm font-semibold">Analytics opcional</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Com sua permissão, registramos páginas e botões usados (sem o que você digita) para melhorar
        o site. Você pode mudar depois em "Preferências de analytics", no rodapé.
        {optOut &&
          " Seu navegador pede para não ser rastreado, então nada será coletado mesmo se aceitar."}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => choose("denied")}>
          Recusar analytics
        </Button>
        <Button variant="outline" onClick={() => choose("granted")}>
          Aceitar analytics
        </Button>
      </div>
    </div>
  );
}
