import { Check, BadgeCheck, BarChart3, Send, ShieldCheck } from "lucide-react";
import type { ProductDetails } from "@/lib/product-details-preview";

/** Detalhes compactos perto do preço. Só o que foi preenchido. */
export function ProductDetailsList({
  details,
  className = "",
  demo = false,
}: {
  details: ProductDetails;
  className?: string;
  demo?: boolean;
}) {
  const rows = [
    details.verified != null && {
      key: "verified",
      icon: BadgeCheck,
      label: "Verificada",
      value: details.verified ? "Sim" : "Não",
    },
    details.spend.trim() && {
      key: "spend",
      icon: BarChart3,
      label: "Total de gastos",
      value: details.spend.trim(),
    },
    details.dispatches.trim() && {
      key: "dispatches",
      icon: Send,
      label: "Disparos por dia",
      value: details.dispatches.trim(),
    },
    details.verifications.trim() && {
      key: "verifications",
      icon: ShieldCheck,
      label: "Verificações",
      value: details.verifications.trim(),
    },
  ].filter(Boolean) as { key: string; icon: typeof BadgeCheck; label: string; value: string }[];
  if (!rows.length) return null;
  return (
    <div className={className}>
      {demo && (
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-warning">
          Detalhes de demonstração
        </p>
      )}
      <dl
        className={`divide-y divide-border/60 rounded-lg border border-border bg-background-secondary/60 text-sm`}
      >
        {rows.map(({ key, icon: Icon, label, value }) => (
          <div key={key} className="flex items-start justify-between gap-3 px-3 py-2">
            <dt className="flex shrink-0 items-center gap-2 text-muted-foreground">
              <Icon className="h-4 w-4 text-primary" aria-hidden />
              {label}
            </dt>
            <dd
              className={`text-right font-semibold ${key === "verified" && value === "Sim" ? "text-success" : ""}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Tópicos estilo Notion com ✓. `limit` encurta no card. */
export function ProductHighlights({
  details,
  limit,
  className = "",
}: {
  details: ProductDetails;
  limit?: number;
  className?: string;
}) {
  const items = details.highlights.filter((h) => h.trim());
  if (!items.length) return null;
  const shown = limit ? items.slice(0, limit) : items;
  return (
    <ul className={`space-y-1 ${className}`}>
      {shown.map((h, i) => (
        <li key={i} className="flex items-start gap-2">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden />
          <span>{h}</span>
        </li>
      ))}
      {limit && items.length > limit && (
        <li className="pl-5 text-muted-foreground">+{items.length - limit} na página do produto</li>
      )}
    </ul>
  );
}
