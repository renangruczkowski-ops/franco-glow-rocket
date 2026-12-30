import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ChevronLeft, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { recommendProxyPlans } from "@/lib/proxy-recommend.functions";

export const Route = createFileRoute("/_dashboard/dashboard/proxy/recomendar")({
  head: () => ({
    meta: [
      { title: "Qual proxy escolher? | Franco Contingência" },
      {
        name: "description",
        content:
          "Conte o uso e os requisitos de conexão e receba as proxies do catálogo mais adequadas.",
      },
      { property: "og:title", content: "Qual proxy escolher? | Franco Contingência" },
      {
        property: "og:description",
        content: "Recomendação assistida de proxies do catálogo Franco.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProxyRecommend,
});

function ProxyRecommend() {
  const recommend = useServerFn(recommendProxyPlans);
  const [usage, setUsage] = useState("");
  const [req, setReq] = useState("");
  const run = useMutation({
    mutationFn: () => recommend({ data: { usage: usage.trim(), requirements: req.trim() } }),
    onError: (e: Error) => toast.error(e.message),
  });
  const r = run.data;

  return (
    <div>
      <Link
        to="/dashboard/proxy"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" /> Minhas proxies
      </Link>
      <DashboardPageHeader
        title="Qual proxy escolher?"
        description="Conte para que vai usar e do que precisa na conexão. Indicamos as opções do catálogo que combinam com você."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-4 rounded-lg border border-border bg-surface p-5 text-sm">
          <div>
            <label htmlFor="usage" className="mb-1 block text-xs text-muted-foreground">
              Uso pretendido
            </label>
            <Textarea
              id="usage"
              rows={4}
              maxLength={1000}
              value={usage}
              onChange={(e) => setUsage(e.target.value)}
              placeholder="Ex.: gerenciar 5 contas de anúncio no Facebook, cada uma em um navegador anti-detect"
            />
          </div>
          <div>
            <label htmlFor="req" className="mb-1 block text-xs text-muted-foreground">
              Requisitos de conexão (opcional)
            </label>
            <Textarea
              id="req"
              rows={4}
              maxLength={1000}
              value={req}
              onChange={(e) => setReq(e.target.value)}
              placeholder="Ex.: IP fixo no Brasil, SOCKS5, estável por 30 dias, 5 IPs"
            />
          </div>
          <Button disabled={usage.trim().length < 5 || run.isPending} onClick={() => run.mutate()}>
            <Sparkles className="size-4" /> {run.isPending ? "Analisando..." : "Recomendar proxies"}
          </Button>
          <p className="text-xs text-muted-foreground">
            A sugestão é automática e usa só os planos disponíveis no catálogo.
          </p>
        </section>
        <section className="rounded-lg border border-border bg-surface p-5 text-sm">
          <h2 className="font-display font-bold">Recomendação</h2>
          {run.isPending ? (
            <Skeleton className="mt-4 h-48" />
          ) : !r ? (
            <p className="mt-3 border-l-2 border-border pl-3 text-muted-foreground">
              As sugestões aparecem aqui.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <p className="leading-relaxed">{r.summary}</p>
              {r.recommendations.map((p) => (
                <div key={p.code} className="rounded-md border border-border bg-background p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-bold">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.price_cents == null
                        ? "Preço sob consulta"
                        : `R$ ${(p.price_cents / 100).toFixed(2).replace(".", ",")}`}{" "}
                      · {p.cycle_days} dias
                    </p>
                  </div>
                  <p className="mt-2">{p.reason}</p>
                  {p.suggested_setup && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Configuração sugerida: {p.suggested_setup}
                    </p>
                  )}
                  <Button asChild size="sm" className="mt-3">
                    <Link to="/proxy" search={{ plano: p.code }}>
                      Ver este plano
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
