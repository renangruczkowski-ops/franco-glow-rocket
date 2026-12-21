import { toast } from "sonner";

/** Se o servidor recusou por falta dos dados do responsável, explica e abre a etapa, guardando a volta. */
export function handleIdentityRequired(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  if (!message.includes("IDENTITY_REQUIRED")) return false;
  toast.info("Antes de comprar ou adicionar saldo, confirme os dados do responsável pela conta.");
  if (typeof window !== "undefined") {
    const back = window.location.pathname + window.location.search;
    window.location.assign(`/dashboard/dados-responsavel?voltar=${encodeURIComponent(back)}`);
  }
  return true;
}

/** Aceita apenas caminhos internos para o retorno. */
export function safeReturnPath(value: unknown): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.includes("\\") ? v : "/dashboard";
}
