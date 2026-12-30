import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getAdminNotifications, searchAdmin } from "@/lib/admin-command.functions";

/** Busca global do Admin: produtos, clientes, pedidos, chamados e fornecedores. */
export function AdminGlobalSearch() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const navigate = useNavigate();
  const run = useServerFn(searchAdmin);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(term.trim()), 300);
    return () => window.clearTimeout(id);
  }, [term]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const { data, isFetching, isError } = useQuery({
    queryKey: ["admin-search", debounced],
    queryFn: () => run({ data: { term: debounced } }),
    enabled: open && debounced.length >= 2,
  });

  const groups = [...new Set((data ?? []).map((item) => item.group))];

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="gap-2"
        onClick={() => setOpen(true)}
        aria-label="Busca global do Admin"
      >
        <Search className="size-4" />
        <span className="hidden md:inline text-muted-foreground">Buscar…</span>
        <kbd className="hidden rounded border border-border px-1 text-[10px] text-muted-foreground lg:inline">
          Ctrl K
        </kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Busca global</DialogTitle>
            <DialogDescription>
              Produtos, clientes, pedidos, chamados e fornecedores.
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Digite ao menos 2 caracteres"
          />
          <div className="max-h-80 overflow-y-auto">
            {debounced.length < 2 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Comece a digitar para buscar.
              </p>
            )}
            {debounced.length >= 2 && isFetching && (
              <p className="py-6 text-center text-sm text-muted-foreground">Buscando…</p>
            )}
            {isError && (
              <p className="py-6 text-center text-sm text-destructive">
                Não foi possível buscar agora.
              </p>
            )}
            {debounced.length >= 2 && !isFetching && !isError && (data ?? []).length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Nenhum resultado encontrado.
              </p>
            )}
            {groups.map((group) => (
              <div key={group} className="mt-3">
                <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group}
                </p>
                <ul className="grid gap-1">
                  {(data ?? [])
                    .filter((item) => item.group === group)
                    .map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-accent"
                          onClick={() => {
                            setOpen(false);
                            void navigate({
                              to: item.to,
                              ...(item.tab ? { search: { tab: item.tab } } : {}),
                            });
                          }}
                        >
                          <span className="block truncate font-medium">{item.title}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {item.subtitle}
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Notificações operacionais reais do Admin (sem dados fictícios). */
export function AdminNotifications() {
  const navigate = useNavigate();
  const load = useServerFn(getAdminNotifications);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-notifications"],
    queryFn: () => load(),
    refetchInterval: 120000,
  });
  const count = data?.length ?? 0;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label="Notificações administrativas"
        >
          <Bell className="size-4" />
          {count > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-warning text-[10px] font-semibold text-warning-foreground">
              {count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="font-medium">Operação</p>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {isLoading && <p className="px-2 py-4 text-sm text-muted-foreground">Carregando…</p>}
          {isError && (
            <p className="px-2 py-4 text-sm text-destructive">Não foi possível carregar.</p>
          )}
          {!isLoading && !isError && count === 0 && (
            <p className="px-2 py-4 text-sm text-muted-foreground">Nada pendente no momento.</p>
          )}
          {(data ?? []).map((item) => (
            <button
              key={item.id}
              type="button"
              className="w-full rounded-md px-3 py-2 text-left hover:bg-accent"
              onClick={() =>
                void navigate({ to: item.to, ...(item.tab ? { search: { tab: item.tab } } : {}) })
              }
            >
              <span className="flex items-center gap-2">
                <Badge variant={item.tone === "warning" ? "destructive" : "secondary"}>
                  {item.tone === "warning" ? "Atenção" : "Info"}
                </Badge>
                <span className="truncate text-sm font-medium">{item.title}</span>
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{item.detail}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
