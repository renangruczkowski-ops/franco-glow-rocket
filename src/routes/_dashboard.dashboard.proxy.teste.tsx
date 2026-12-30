import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Activity } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyProxySubscriptions } from "@/lib/proxy.functions";
import { PRODUCT_KIND_LABEL, asKind, proxyCode } from "@/lib/proxy-pricing";
import { ProxyTestDialog } from "@/components/proxy-test-dialog";

export const Route = createFileRoute("/_dashboard/dashboard/proxy/teste")({
  head: () => ({
    meta: [
      { title: "Teste de proxy | Franco Contingência" },
      { name: "description", content: "Teste real de conexão das suas proxies Franco." },
      { property: "og:title", content: "Teste de proxy | Franco Contingência" },
      {
        property: "og:description",
        content: "Teste a conexão das suas proxies pelo servidor da Franco.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProxyTestPage,
});

function ProxyTestPage() {
  const list = useServerFn(listMyProxySubscriptions);
  // A lista vem do servidor já filtrada pelo dono; o teste revalida a propriedade no backend.
  const q = useQuery({ queryKey: ["my-proxies"], queryFn: () => list() });
  const rows = (q.data ?? []).filter(
    (r) =>
      r.status === "active" &&
      r.has_supplier &&
      !r.is_qa &&
      asKind((r.plan_snapshot as { product_kind?: string })?.product_kind) !== "residential",
  );
  const [picked, setPicked] = useState<string>("");
  const current = rows.find((r) => r.id === picked) ?? (rows.length === 1 ? rows[0] : undefined);

  return (
    <div>
      <DashboardPageHeader
        title="Teste de proxy"
        description="Conexão real feita pelo servidor da Franco com os dados guardados da sua proxy. Nenhuma senha aparece aqui."
      />
      {q.isPending ? (
        <Skeleton className="h-40" />
      ) : q.isError ? (
        <p className="text-sm text-destructive">Não foi possível carregar suas proxies.</p>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-8 text-center">
          <Activity className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-semibold">Nenhuma proxy ativa para testar.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            O teste fica disponível para proxies IPv6, IPv4 e ISP ativas.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Button asChild variant="outline">
              <Link to="/dashboard/proxy">Minhas proxies</Link>
            </Button>
            <Button asChild>
              <Link to="/proxy" search={{ plano: "" }}>
                Comprar proxy
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border border-border bg-surface p-5">
          <label className="block text-sm font-medium" htmlFor="proxy-pick">
            Proxy
          </label>
          <select
            id="proxy-pick"
            className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
            value={current?.id ?? ""}
            onChange={(e) => setPicked(e.target.value)}
          >
            {rows.length > 1 && <option value="">Escolha uma proxy</option>}
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {proxyCode(r.number)} ·{" "}
                {
                  PRODUCT_KIND_LABEL[
                    asKind((r.plan_snapshot as { product_kind?: string })?.product_kind)
                  ]
                }{" "}
                · {r.location}
              </option>
            ))}
          </select>
          {current && (
            <ProxyTestDialog
              key={current.id}
              subscriptionId={current.id}
              label="Testar agora"
              size="default"
              variant="default"
            />
          )}
          <p className="text-xs text-muted-foreground">
            Limite: 1 teste a cada 15 segundos por proxy e 20 por hora por conta. SOCKS5 ainda em
            validação com o fornecedor.
          </p>
        </div>
      )}
    </div>
  );
}
