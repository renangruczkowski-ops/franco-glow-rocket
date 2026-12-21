import { AlertTriangle } from "lucide-react";
import { useSiteSettings } from "@/lib/site-config";

/** Aviso discreto exibido em todo o site quando o modo manutenção está ligado no Admin. */
export function MaintenanceNotice() {
  const settings = useSiteSettings();
  if (String(settings["system.maintenance_mode"] ?? "false").toLowerCase() !== "true") return null;
  const message = settings["system.maintenance_message"] || "Estamos em manutenção rápida.";
  return (
    <div className="flex items-center justify-center gap-2 bg-warning/15 px-4 py-2 text-center text-sm text-warning-foreground">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}
