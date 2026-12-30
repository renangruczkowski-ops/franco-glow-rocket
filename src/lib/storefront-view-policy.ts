export const VIEW_HEADER = "x-franco-view-customer";
export const VIEW_READ_ONLY =
  "Modo visualização: somente leitura. Compras e alterações estão desabilitadas.";
export const VIEW_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_READS = new Set([
  "getStorefrontCatalog",
  "getPublicSiteSettings",
  "getPublicSections",
  "getHomeBanners",
  "getPublicBmStock",
  "getPublicBmBySlug",
  "getProductFeedback",
  "getStorefrontCustomerView",
]);
const PANEL_READS = new Set(["getCustomerPortalView", "getAdminIdentity", "getAccountAccess"]);
export function assertViewRead(method: string, name: string, storefront: boolean) {
  if (
    method.toUpperCase() !== "GET" ||
    !(PUBLIC_READS.has(name) || (!storefront && PANEL_READS.has(name)))
  )
    throw new Error(VIEW_READ_ONLY);
}
export function isViewStorePath(path: string) {
  if (["/bms-com-gastos/checkout", "/bms-com-gastos/carrinho"].includes(path)) return false;
  return (
    path === "/" ||
    ["/loja", "/mais-vendidos", "/produto/", "/bms-com-gastos", "/ferramentas", "/mentorias"].some(
      (p) => path === p || path.startsWith(p.endsWith("/") ? p : p + "/"),
    )
  );
}
export function requestViewId(request: Request) {
  const explicit = request.headers.get(VIEW_HEADER);
  if (explicit) return explicit;
  const url = new URL(request.url);
  const ref = request.headers.get("referer");
  if (!ref) return url.searchParams.get("francoView");
  const origin = new URL(ref);
  return origin.origin === url.origin ? origin.searchParams.get("francoView") : null;
}
