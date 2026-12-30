import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";

export type Theme = "dark" | "light";

const ThemeContext = createContext<{ theme: Theme; toggle: () => void; forced: boolean }>({
  theme: "dark",
  toggle: () => {},
  forced: false,
});

/** Rotas do ecossistema Proxy sempre escuras, sem alterar a preferência salva. */
export const isProxyPath = (p: string) => /^\/(proxy|dashboard\/proxy)(\/|$)/.test(p);

/** Tela do e-mail temporário: única área com cruzamento suave de tema por enquanto. */
export const isTempEmailPath = (p: string) => /^\/email-temporario(\/|$)/.test(p);

const THEME_FADE_MS = 200;

export const themeInitScript = `(function(){try{var p=location.pathname;if(/^\\/(proxy|dashboard\\/proxy)(\\/|$)/.test(p)){document.documentElement.dataset.theme='dark';return;}var t=localStorage.getItem('franco-theme');document.documentElement.dataset.theme=t==='light'?'light':'dark';}catch(e){document.documentElement.dataset.theme='dark';}})();`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("dark");
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const forced = isProxyPath(pathname);

  useEffect(() => {
    setTheme(window.localStorage.getItem("franco-theme") === "light" ? "light" : "dark");
  }, []);

  useEffect(() => {
    document.documentElement.dataset["theme"] = forced ? "dark" : theme;
  }, [theme, forced]);

  const fadeTimer = useRef<number | undefined>(undefined);

  /** Aplica o cruzamento suave antes de trocar o tema e o limpa ao terminar. */
  function fadeThemeChange() {
    const root = document.documentElement;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.classList.add("theme-fading");
    // Segura o esquema nativo de origem (barra de rolagem, campos, preenchimento automático)
    // durante o cruzamento; ele só assume o tema novo quando a troca termina.
    root.style.colorScheme = getComputedStyle(root).colorScheme;
    if (fadeTimer.current !== undefined) window.clearTimeout(fadeTimer.current);
    fadeTimer.current = window.setTimeout(() => {
      root.classList.remove("theme-fading");
      root.style.removeProperty("color-scheme");
      fadeTimer.current = undefined;
    }, THEME_FADE_MS + 60);
  }

  useEffect(
    () => () => {
      if (fadeTimer.current !== undefined) window.clearTimeout(fadeTimer.current);
    },
    [],
  );

  function toggle() {
    if (!forced && isTempEmailPath(pathname)) fadeThemeChange();
    setTheme((current) => {
      const next: Theme = current === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem("franco-theme", next);
      } catch {
        /* indisponível */
      }
      return next;
    });
  }

  return (
    <ThemeContext.Provider value={{ theme: forced ? "dark" : theme, toggle, forced }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
