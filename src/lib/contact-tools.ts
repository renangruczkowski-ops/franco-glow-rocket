import { francoContactWhatsapp } from "@/lib/platform-links";

export function whatsappAudience(
  path: string,
  signedIn: boolean,
): "atendimento" | "suporte" | null {
  if (path === "/") return "atendimento";
  if (
    signedIn &&
    (path === "/dashboard" ||
      path.startsWith("/dashboard/") ||
      path === "/admin" ||
      path.startsWith("/admin/"))
  )
    return "suporte";
  return null;
}

export function officialWhatsapp(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      ["wa.me", "api.whatsapp.com", "chat.whatsapp.com"].includes(url.hostname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Contato de cada botão: valor salvo no Admin ou o número oficial da Franco. */
export function whatsappContactHref(
  audience: "atendimento" | "suporte",
  settings: Record<string, string>,
): string | null {
  const saved = officialWhatsapp(
    settings[audience === "suporte" ? "contact.support_whatsapp" : "contact.attendance_whatsapp"],
  );
  return saved ?? francoContactWhatsapp;
}

export function extensionLinks(
  settings: Record<string, string>,
): Array<{ name: string; url: string }> {
  try {
    const rows: unknown = JSON.parse(settings["tools.extensions"] ?? "[]");
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row) => {
      if (!row || typeof row.name !== "string" || typeof row.url !== "string") return [];
      try {
        const url = new URL(row.url);
        return url.protocol === "https:" &&
          [
            "chromewebstore.google.com",
            "chrome.google.com",
            "microsoftedge.microsoft.com",
            "addons.mozilla.org",
          ].includes(url.hostname)
          ? [{ name: row.name, url: url.href }]
          : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

/** Preview changes never override the owner's hosted section switches. */
export const mentorshipToolsPreview = false; // a prévia segue o site oficial: só Admin vê seções ocultas
