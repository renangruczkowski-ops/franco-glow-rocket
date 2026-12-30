import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Eye, ExternalLink, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { ProxyAccessDiagnostic } from "@/components/proxy-access-diagnostic";
import { AdminHomeOrder } from "@/components/admin-home-order";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/query-state";
import { Switch } from "@/components/ui/switch";
import {
  listSectionVisibility,
  setSectionOrder,
  setSectionVisibility,
} from "@/lib/section-visibility.functions";
import { SECTION_VISIBILITY_QUERY } from "@/lib/section-visibility";

export const Route = createFileRoute("/_admin/admin/visibilidade")({
  head: () => ({
    meta: [
      { title: "Visibilidade das seções | Admin Franco" },
      { name: "description", content: "Ligue ou desligue seções do site e do painel do cliente." },
      { property: "og:title", content: "Visibilidade das seções | Admin Franco" },
      { property: "og:description", content: "Controle central de visibilidade das seções." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: VisibilityPage,
});

function VisibilityPage() {
  const fetchList = useServerFn(listSectionVisibility);
  const save = useServerFn(setSectionVisibility);
  const queryClient = useQueryClient();
  const [term, setTerm] = useState("");
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-section-visibility"],
    queryFn: () => fetchList(),
  });
  const toggle = useMutation({
    mutationFn: (input: { key: string; visible: boolean }) => save({ data: input }),
    onSuccess: (_r, input) => {
      toast.success(
        input.visible ? "Seção visível para clientes." : "Seção ocultada para clientes.",
      );
      void queryClient.invalidateQueries({ queryKey: ["admin-section-visibility"] });
      void queryClient.invalidateQueries({ queryKey: SECTION_VISIBILITY_QUERY });
      void queryClient.invalidateQueries({ queryKey: ["customer-portal"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const reorder = useServerFn(setSectionOrder);
  const move = useMutation({
    mutationFn: (keys: string[]) => reorder({ data: { keys } }),
    onSuccess: () => {
      toast.success("Nova ordem gravada.");
      void queryClient.invalidateQueries({ queryKey: ["admin-section-visibility"] });
      void queryClient.invalidateQueries({ queryKey: SECTION_VISIBILITY_QUERY });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const shift = (groupRows: { key: string }[], index: number, dir: -1 | 1) => {
    const all = (data ?? [])
      .filter(
        (r) => r.group_name === (groupRows[0] as { group_name?: string } | undefined)?.group_name,
      )
      .map((r) => r.key);
    const from = all.indexOf(groupRows[index]!.key);
    const to = from + dir;
    if (to < 0 || to >= all.length) return;
    const next = [...all];
    [next[from], next[to]] = [next[to]!, next[from]!];
    move.mutate(next);
  };
  const groups = useMemo(() => {
    const q = term.trim().toLowerCase();
    const rows = (data ?? []).filter(
      (r) => !q || `${r.label} ${r.route ?? ""} ${r.description ?? ""}`.toLowerCase().includes(q),
    );
    const map = new Map<string, typeof rows>();
    for (const r of rows) map.set(r.group_name, [...(map.get(r.group_name) ?? []), r]);
    return [...map.entries()];
  }, [data, term]);
  const hidden = (data ?? []).filter((r) => !r.visible).length;

  return (
    <AdminSection
      eyebrow="Conteúdo"
      title="Visibilidade das seções"
      description="Oculte ou exiba seções para visitantes e clientes sem apagar páginas, produtos ou textos. Login, conta, segurança e checkout nunca são ocultados. A administração continua acessando seções ocultas para revisar."
      icon={Eye}
    >
      <div className="mt-6">
        <AdminHomeOrder />
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Buscar seção"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Buscar seção..."
            className="pl-9"
          />
        </div>
        {data && (
          <span className="text-sm text-muted-foreground">
            {data.length - hidden} visíveis · {hidden} ocultas
          </span>
        )}
      </div>
      {isError ? (
        <div className="mt-6">
          <QueryErrorState
            error={error}
            onRetry={() => void refetch()}
            retrying={isFetching}
            what="as seções"
          />
        </div>
      ) : isLoading ? (
        <Skeleton className="mt-6 h-72 w-full" />
      ) : (
        <div className="mt-6 grid gap-6">
          {groups.length === 0 && !isError && (
            <p className="text-sm text-muted-foreground">Nenhuma seção encontrada.</p>
          )}
          {groups.map(([group, rows]) => (
            <section key={group} className="rounded-lg border border-border bg-surface">
              <h2 className="border-b border-border px-5 py-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {group}
              </h2>
              <ul className="divide-y divide-border">
                {rows.map((row, index) => {
                  const pending = toggle.isPending && toggle.variables?.key === row.key;
                  return (
                    <li
                      key={row.key}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{row.label}</span>
                          {row.visible ? (
                            <Badge>Visível</Badge>
                          ) : (
                            <Badge variant="secondary">Oculta</Badge>
                          )}
                          {row.route && (
                            <Link
                              to={row.route}
                              target="_blank"
                              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                            >
                              {row.route}
                              <ExternalLink className="size-3" />
                            </Link>
                          )}
                        </div>
                        {row.description && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Afeta: {row.description}
                          </p>
                        )}
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Atualizado em {new Date(row.updated_at).toLocaleString("pt-BR")}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="mr-1 text-xs text-muted-foreground">
                          Posição {index + 1}
                        </span>
                        <Button
                          variant="outline"
                          size="icon"
                          className="size-8"
                          aria-label={`Subir ${row.label}`}
                          disabled={move.isPending || index === 0 || Boolean(term)}
                          onClick={() => shift(rows, index, -1)}
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="size-8"
                          aria-label={`Descer ${row.label}`}
                          disabled={move.isPending || index === rows.length - 1 || Boolean(term)}
                          onClick={() => shift(rows, index, 1)}
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                      </div>
                      <label className="flex items-center gap-3 text-sm">
                        Visível para clientes
                        <Switch
                          checked={row.visible}
                          disabled={pending}
                          aria-label={`Visível para clientes: ${row.label}`}
                          onCheckedChange={(visible) => toggle.mutate({ key: row.key, visible })}
                        />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      <div className="mt-8">
        <ProxyAccessDiagnostic />
      </div>
    </AdminSection>
  );
}
