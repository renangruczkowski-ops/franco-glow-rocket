import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/lib/theme-context";
export function ThemeToggleCard() {
  const { theme, toggle } = useTheme();
  return (
    <section className="max-w-2xl rounded-lg border border-border bg-surface p-6">
      <h2 className="font-display text-xl font-semibold">Aparência</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Use a versão clara ou escura da identidade Franco.
      </p>
      <Button variant="outline" className="mt-5" onClick={toggle}>
        {theme === "dark" ? <Sun /> : <Moon />}
        {theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
      </Button>
    </section>
  );
}
