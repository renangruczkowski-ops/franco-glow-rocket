import { useEffect, useRef } from "react";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
type Api = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};
const api = () => (window as Window & { turnstile?: Api }).turnstile;
let scriptPromise: Promise<void> | undefined;
function load(): Promise<void> {
  if (api()) return Promise.resolve();
  if (!scriptPromise)
    scriptPromise = new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = SCRIPT;
      tag.async = true;
      tag.defer = true;
      tag.onload = () => resolve();
      tag.onerror = () => {
        scriptPromise = undefined;
        tag.remove();
        reject(Error("challenge unavailable"));
      };
      document.head.appendChild(tag);
    });
  return scriptPromise;
}
export function AuthTurnstile({
  siteKey,
  onToken,
  resetKey,
}: {
  siteKey: string;
  onToken: (token: string) => void;
  resetKey: number;
}) {
  const el = useRef<HTMLDivElement>(null),
    id = useRef<string | undefined>(undefined);
  const cb = useRef(onToken);
  useEffect(() => {
    cb.current = onToken;
  }, [onToken]);
  useEffect(() => {
    let active = true;
    void load()
      .then(() => {
        if (!active || !el.current || !api()) return;
        id.current = api()?.render(el.current, {
          sitekey: siteKey,
          callback: (token: string) => cb.current(token),
          "expired-callback": () => cb.current(""),
          "error-callback": () => cb.current(""),
        });
      })
      .catch(() => {
        if (active) cb.current("");
      });
    return () => {
      active = false;
      if (id.current) {
        api()?.remove(id.current);
        id.current = undefined;
      }
    };
  }, [siteKey]);
  useEffect(() => {
    if (id.current) {
      api()?.reset(id.current);
      cb.current("");
    }
  }, [resetKey]);
  return <div ref={el} aria-label="Verificação contra robôs" className="min-h-16" />;
}
