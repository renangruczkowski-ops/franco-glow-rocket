/**
 * Estilos básicos aplicados ao HTML de uma mensagem antes de ela entrar no iframe
 * isolado da tela de e-mail temporário.
 *
 * O documento dentro do iframe não enxerga as variáveis CSS da loja, então usamos
 * as cores de sistema (Canvas / CanvasText) guiadas pelo `color-scheme` do tema
 * ativo: no escuro o fundo fica escuro e os caracteres saem brancos; no claro,
 * fundo claro e caracteres escuros. Sem isso o navegador pinta o texto de preto,
 * que some sobre a superfície escura da tela.
 *
 * Os links precisam de um tratamento à parte: a cor de sistema `LinkText` não
 * acompanha o `color-scheme` (continua o azul escuro de sempre) e as mensagens
 * costumam trazer a cor escrita no próprio HTML, também escura. Por isso a cor do
 * link vem de fora, lida do token de acento da loja, e é aplicada com `!important`
 * — exceto nos links que já são botões e trazem fundo próprio, que mantêm a cor
 * escolhida por quem enviou a mensagem.
 */
export type TempMailTheme = "dark" | "light";

/** Token da loja usado para links: claro no tema escuro, escuro no tema claro. */
const LINK_TOKEN = "--accent-foreground";

/** Só valores de cor legítimos entram no estilo; `<` e `;` ficariam de fora. */
const SAFE_COLOR = /^[#a-zA-Z0-9(),.%\s/-]+$/;

/** Links que já são botões (fundo próprio) preservam a cor do e-mail. */
const BUTTON_GUARDS =
  ':not([style*="background"]):not([style*="bgcolor"]):not([class*="btn"]):not([class*="button"])';

/**
 * Lê do documento da loja a cor que os links da mensagem devem usar. Fora do
 * navegador (SSR) devolve undefined, e o iframe volta à cor de link padrão.
 */
export const readTempMailLinkColor = (): string | undefined => {
  if (typeof document === "undefined") return undefined;
  try {
    const value = getComputedStyle(document.documentElement).getPropertyValue(LINK_TOKEN).trim();
    return value.length > 0 && SAFE_COLOR.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

export const tempMailDocStyle = (theme: TempMailTheme, linkColor?: string): string => {
  const raw = linkColor?.trim() ?? "";
  const link = raw.length > 0 && SAFE_COLOR.test(raw) ? raw : "LinkText";
  return (
    `<style>:root{color-scheme:${theme}}` +
    `html,body{margin:0;padding:0;background:Canvas!important;color:CanvasText!important}` +
    `body{padding:16px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.75;overflow-wrap:anywhere}` +
    `a${BUTTON_GUARDS}{color:${link}!important;text-decoration:underline!important}` +
    `img{max-width:100%;height:auto}</style>`
  );
};
