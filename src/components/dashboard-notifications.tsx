import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { markNotificationsRead } from "@/lib/dashboard.functions";
import { useCustomerPortal } from "@/lib/use-customer-portal";

export function DashboardNotifications() {
  const { data } = useCustomerPortal();
  const markRead = useServerFn(markNotificationsRead);
  const queryClient = useQueryClient();
  const items = (data?.notifications ?? []).slice(0, 6);
  const unread = data?.metrics.unreadNotifications ?? 0;
  async function readAll() {
    await markRead({ data: {} });
    await queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
  }
  return (
    <div className="rounded-lg border border-border bg-surface p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
          <Bell className="size-4" /> Notificações{unread > 0 ? ` (${unread})` : ""}
        </p>
        {unread > 0 ? (
          <Button size="sm" variant="ghost" onClick={() => void readAll()}>
            Marcar como lidas
          </Button>
        ) : null}
      </div>
      <div className="mt-4 space-y-3">
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma notificação por enquanto.</p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className={`rounded-md border border-border p-4 text-sm ${item.read_at ? "" : "bg-accent/40"}`}
            >
              <p className="font-medium">{item.title}</p>
              {item.body ? <p className="mt-1 text-muted-foreground">{item.body}</p> : null}
              <p className="mt-2 text-xs text-muted-foreground">
                {new Date(item.created_at).toLocaleString("pt-BR")}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
