import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { listMyNotifications, markNotificationsRead } from "@/lib/dashboard.functions";
import { useMailSound } from "@/components/temp-email/use-mail-sound";
import { useEffect, useRef, useState } from "react";

/** Sino do cliente: fica aceso até a notificação ser clicada; o clique marca como lida e leva ao link. */
export function NotificationBell() {
  const list = useServerFn(listMyNotifications);
  const markRead = useServerFn(markNotificationsRead);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["my-notifications"],
    queryFn: () => list(),
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });
  const items = q.data ?? [];
  const unread = items.filter((n) => !n.read_at).length;
  const { play } = useMailSound();
  const seenUnread = useRef(unread);
  // Toca só quando um aviso chega com a página aberta; avisos antigos não são reproduzidos ao abrir.
  useEffect(() => {
    if (unread > seenUnread.current) play();
    seenUnread.current = unread;
  }, [unread, play]);

  async function openItem(n: (typeof items)[number]) {
    setOpen(false);
    if (!n.read_at) {
      await markRead({ data: { ids: [n.id] } }).catch(() => undefined);
    }
    void qc.invalidateQueries({ queryKey: ["my-notifications"] });
    void qc.invalidateQueries({ queryKey: ["customer-portal"] });
    if (n.link?.startsWith("/")) window.location.assign(n.link);
    else void navigate({ to: "/dashboard" });
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread ? `Notificações: ${unread} não lidas` : "Notificações"}
        >
          <Bell className={unread ? "text-primary" : undefined} />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex size-5 animate-pulse items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <p className="border-b border-border px-4 py-3 text-sm font-semibold">Notificações</p>
        <div className="max-h-96 overflow-y-auto">
          {items.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Nenhuma notificação por enquanto.</p>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => void openItem(n)}
                className={`block w-full border-b border-border px-4 py-3 text-left text-sm last:border-0 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none ${n.read_at ? "" : "bg-primary/10"}`}
              >
                <span className="flex items-center gap-2 font-medium">
                  {!n.read_at && <span className="size-2 shrink-0 rounded-full bg-primary" />}
                  {n.title}
                </span>
                {n.body && <span className="mt-1 block text-muted-foreground">{n.body}</span>}
                <span className="mt-1 block text-xs text-muted-foreground">
                  {new Date(n.created_at).toLocaleString("pt-BR")}
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
