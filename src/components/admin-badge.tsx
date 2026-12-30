import { Crown, ShieldCheck } from "lucide-react";

export function AdminRoleBadge({
  level,
  className = "",
}: {
  level: "super_admin" | "admin";
  className?: string;
}) {
  if (level === "super_admin") {
    return (
      <span
        title="Super Admin"
        className={`inline-flex items-center gap-1 rounded-full border border-gold/60 bg-gold-soft whitespace-nowrap px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold ${className}`}
      >
        <Crown className="size-3" /> Super Admin
      </span>
    );
  }
  return (
    <span
      title="Administrador"
      className={`inline-flex items-center gap-1 rounded-full border border-border bg-accent whitespace-nowrap px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground ${className}`}
    >
      <ShieldCheck className="size-3" /> Administrador
    </span>
  );
}
