import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, RefreshCw, ScrollText } from "lucide-react";
import { AdminSection } from "@/components/admin-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getLogCenter, type LogCategory, type LogRow } from "@/lib/admin-logs.functions";
import { csvRow } from "@/lib/csv-safe";

export const Route = createFileRoute("/_admin/admin/logs")({
  head: () => ({
    meta: [
      { title: "Central de Logs | Admin Franco" },
      {
        name: "description",
        content: "Auditoria de atividades, logins e alterações de todas as contas.",
      },
      { property: "og:title", content: "Central de Logs | Admin Franco" },
      {
        property: "og:description",
        content: "Auditoria de atividades, logins e alterações de todas as contas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LogsPage,
});

const CATS: { v: LogCategory; l: string }[] = [
  { v: "all", l: "Tudo" },
  { v: "auth", l: "Login e acesso" },
  { v: "admin", l: "Alterações administrativas" },
  { v: "orders", l: "Pedidos" },
  { v: "finance", l: "Financeiro" },
  { v: "security", l: "Segurança" },
];
const CAT_LABEL: Record<string, string> = {
  auth: "Acesso",
  admin: "Admin",
  orders: "Pedido",
  finance: "Financeiro",
  security: "Segurança",
};
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const dayIso = (d: string, end = false) =>
  d ? new Date(`${d}T${end ? "23:59:59" : "00:00:00"}-03:00`).toISOString() : undefined;

function LogsPage() {
  const fetchLogs = useServerFn(getLogCenter);
  const [category, setCategory] = useState<LogCategory>("all");
  const [user, setUser] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [ip, setIp] = useState("");
  const [env, setEnv] = useState<"all" | "production" | "sandbox">("all");
  const [applied, setApplied] = useState({
    user: "",
    search: "",
    from: "",
    to: "",
    ip: "",
    env: "all" as "all" | "production" | "sandbox",
  });
  const [open, setOpen] = useState<LogRow | null>(null);
  const q = useQuery({
    queryKey: ["log-center", category, applied],
    queryFn: () =>
      fetchLogs({
        data: {
          category,
          user: applied.user,
          search: applied.search,
          ip: applied.ip,
          environment: applied.env,
          from: dayIso(applied.from),
          to: dayIso(applied.to, true),
          limit: 300,
        },
      }),
    retry: false,
  });
  const exportCsv = () => {
    const rows = q.data?.rows ?? [];
    const csv = [
      "data_hora,categoria,tipo,resumo,usuario,ambiente,ip,navegador",
      ...rows.map((r) =>
        csvRow([
          fmt(r.at),
          CAT_LABEL[r.category],
          r.type,
          r.summary,
          r.userLabel ?? r.userId,
          r.environment,
          r.ip ?? "IP indisponível",
          r.userAgent,
        ]),
      ),
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };
  const s = q.data?.summary;
  return (
    <AdminSection
      eyebrow="Super Admin"
      icon={ScrollText}
      title="Central de Logs"
      description="Somente Super Admin. Junta logins, alterações administrativas, pedidos, financeiro e segurança de todas as contas. Horários em Brasília."
    >
      {q.isError ? (
        <QueryErrorState
          error={q.error}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
          what="os logs"
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[
              ["Logins hoje", s?.logins],
              ["Logins falhos", s?.fails],
              ["Usuários ativos", s?.activeUsers],
              ["Pedidos", s?.orders],
              ["Mov. financeiras", s?.finance],
              ["Alterações Admin", s?.admin],
              ["Eventos de segurança", s?.security],
            ].map(([l, v]) => (
              <div key={String(l)} className="rounded-lg border border-border bg-surface p-3">
                <p className="text-xs text-muted-foreground">{l}</p>
                <p className="mt-1 text-2xl font-semibold">{v ?? "—"}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {CATS.map((c) => (
              <Button
                key={c.v}
                size="sm"
                variant={category === c.v ? "default" : "outline"}
                onClick={() => setCategory(c.v)}
              >
                {c.l}
              </Button>
            ))}
          </div>
          <form
            className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_10rem_9rem_auto_auto_auto_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              setApplied({ user, search, from, to, ip, env });
            }}
          >
            <Input
              placeholder="Conta: e-mail, usuário ou ID"
              value={user}
              onChange={(e) => setUser(e.target.value)}
            />
            <Input
              placeholder="Buscar no evento"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Input placeholder="IP" value={ip} onChange={(e) => setIp(e.target.value)} />
            <select
              aria-label="Ambiente"
              className="h-10 rounded-md border border-border bg-background px-2 text-sm"
              value={env}
              onChange={(e) => setEnv(e.target.value as "all")}
            >
              <option value="all">Todos ambientes</option>
              <option value="production">Produção</option>
              <option value="sandbox">Sandbox</option>
            </select>
            <Input
              type="date"
              aria-label="De"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Input
              type="date"
              aria-label="Até"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            <Button type="submit">
              <RefreshCw className="mr-1 size-4" />
              Filtrar
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={exportCsv}
              disabled={!q.data?.rows.length}
            >
              <Download className="mr-1 size-4" />
              CSV
            </Button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">
            Sem datas: últimos 7 dias. IP capturado no servidor a partir da hospedagem; eventos
            antigos ou sem IP confiável aparecem como "IP indisponível". IPs são apagados após 180
            dias.
          </p>
          {q.isLoading ? (
            <Skeleton className="mt-4 h-96" />
          ) : (
            <div className="mt-4 overflow-x-auto rounded-lg border border-border bg-surface">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data/hora</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Evento</TableHead>
                    <TableHead>Conta</TableHead>
                    <TableHead>Ambiente</TableHead>
                    <TableHead>IP</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(q.data?.rows ?? []).map((r) => (
                    <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
                      <TableCell className="whitespace-nowrap text-xs">{fmt(r.at)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            r.severity === "critical"
                              ? "destructive"
                              : r.severity === "warning"
                                ? "outline"
                                : "secondary"
                          }
                        >
                          {CAT_LABEL[r.category]}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-md">
                        <p className="truncate text-sm font-medium">{r.type}</p>
                        <p className="truncate text-xs text-muted-foreground">{r.summary}</p>
                      </TableCell>
                      <TableCell className="text-sm">
                        {r.userLabel ?? (r.userId ? r.userId.slice(0, 8) : "Sistema")}
                      </TableCell>
                      <TableCell className="text-xs">
                        {r.environment === "sandbox"
                          ? "Sandbox"
                          : r.environment === "production"
                            ? "Produção"
                            : "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {r.ip ?? "IP indisponível"}
                      </TableCell>
                    </TableRow>
                  ))}
                  {(q.data?.rows ?? []).length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-10 text-center text-sm text-muted-foreground"
                      >
                        Nenhum registro com esses filtros.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
      <Dialog open={open !== null} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{open?.type}</DialogTitle>
          </DialogHeader>
          {open && (
            <dl className="space-y-1 text-sm">
              {[
                ["Data/hora", fmt(open.at)],
                ["Categoria", CAT_LABEL[open.category]],
                ["Resumo", open.summary],
                ["Conta", open.userLabel ?? open.userId ?? "Sistema"],
                ["ID da conta", open.userId ?? "—"],
                ["Ambiente", open.environment ?? "—"],
                ["IP", open.ip ?? "IP indisponível"],
                ["Navegador", open.userAgent ?? "Não registrado"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-border/50 py-1">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-all text-right">{v}</dd>
                </div>
              ))}
              <pre className="mt-3 max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">
                {open.details}
              </pre>
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </AdminSection>
  );
}
