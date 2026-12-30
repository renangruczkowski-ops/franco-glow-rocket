import { Gift, Sparkles } from "lucide-react";
import type { CourtesyInfo } from "@/lib/courtesy";
import { cn } from "@/lib/utils";

/** Selo pequeno "Brinde" com brilho (usado em listas e cartões). */
export function GiftTag({ className }: { className?: string }) {
  return (
    <span className={cn("gift-tag", className)}>
      <Gift className="size-3.5 shrink-0" aria-hidden />
      Brinde
    </span>
  );
}

/** Faixa especial do brinde: deixa claro que é presente da equipe e o motivo. */
export function CourtesyBanner({
  info,
  compact = false,
  className,
}: {
  info: CourtesyInfo;
  compact?: boolean;
  className?: string;
}) {
  return (
    <section
      aria-label="Brinde da equipe"
      className={cn("gift-banner", compact && "gift-banner-compact", className)}
    >
      <span className="gift-banner-icon" aria-hidden>
        <Gift className={compact ? "size-5" : "size-7"} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="gift-banner-kicker">
          <Sparkles className="size-3.5" aria-hidden />
          Presente da equipe Franco
        </p>
        <p
          className={cn(
            "font-display font-bold leading-tight",
            compact ? "text-base" : "text-lg sm:text-xl",
          )}
        >
          Você ganhou um brinde!
        </p>
        <p className="mt-1 text-sm">
          <span className="font-semibold">Motivo:</span> {info.reason}
        </p>
        {!compact && (
          <p className="mt-1 text-xs opacity-80">
            Sem nenhuma cobrança{info.forOrder ? ` · referente ao pedido #${info.forOrder}` : ""}.
          </p>
        )}
      </div>
    </section>
  );
}
