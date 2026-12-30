/** Only same-origin application paths may be resumed after authentication. */
export function resolveAuthDestination(intended: string | null): string {
  if (!intended || intended.includes("\\") || intended.startsWith("//")) return "/dashboard";
  const path = intended.split(/[?#]/)[0];
  return ["/admin", "/bms-com-gastos", "/proxy"].some(
    (prefix) => path === prefix || path?.startsWith(`${prefix}/`),
  )
    ? intended
    : "/dashboard";
}
