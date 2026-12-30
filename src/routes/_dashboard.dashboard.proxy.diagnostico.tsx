import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ChevronLeft, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { DashboardPageHeader } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listMyProxySubscriptions } from "@/lib/proxy.functions";
import { diagnoseProxyIssue } from "@/lib/proxy-diagnostics.functions";
import { proxyCode } from "@/lib/proxy-pricing";

export const Route = createFileRoute("/_dashboard/dashboard/proxy/diagnostico")({
  head: () => ({
    meta: [
      { title: "Diagnóstico de proxy | Franco Contingência" },
      {
        name: "description",
        content: "Descreva o erro da sua proxy e receba a causa provável com passos de correção.",
      },
      { property: "og:title", content: "Diagnóstico de proxy | Franco Contingência" },
      {
        property: "og:description",
        content: "Análise assistida de erros de conexão das suas proxies.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProxyDiagnostics,
});

function ProxyDiagnostics() {
  const fetchList = useServerFn(listMyProxySubscriptions);
  const diagnose = useServerFn(diagnoseProxyIssue);
  const q = useQuery({ queryKey: ["my-proxy-subscriptions"], queryFn: () => fetchList() });
  const [id, setId] = useState("");
  const [message, setMessage] = useState("");
  const [analysis, setAnalysis] = useState<string | null>(null);

  const run = useMutation({
    mutationFn: () => diagnose({ data: { subscriptionId: id, message: message.trim() } }),
    onSuccess: (r) => setAnalysis(r.analysis),
    onError: (e: Error) => toast.error(e.message),
  });

  const list = q.data ?? [];
  const ready = id !== "" && message.trim().length >= 5;

  return (
    <div>
      <Link
        to="/dashboard/proxy"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" /> Minhas proxies
      </Link>
      <DashboardPageHeader
        title="Diagnóstico de erro"
        description="Informe a mensagem de erro e escolha a proxy afetada para receber a causa provável e os passos de correção."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-surface p-5 text-sm">
          <h2 className="font-display font-bold">Descreva o problema</h2>
          {q.isPending ? (
            <Skeleton className="mt-4 h-40" />
          ) : list.length === 0 ? (
            <p className="mt-3 border-l-2 border-border pl-3 text-muted-foreground">
              Você ainda não tem proxies para diagnosticar.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground" id="proxy-select-label">
                  Proxy afetada
                </label>
                <Select value={id} onValueChange={setId}>
                  <SelectTrigger aria-labelledby="proxy-select-label">
                    <SelectValue placeholder="Escolha uma proxy" />
                  </SelectTrigger>
                  <SelectContent>
                    {list.map((s) => {
                      const snap = s.plan_snapshot as { public_name?: string } | null;
                      return (
                        <SelectItem key={s.id} value={s.id}>
                          {proxyCode(s.number)} · {snap?.public_name ?? "Proxy"}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label htmlFor="proxy-error" className="mb-1 block text-xs text-muted-foreground">
                  Mensagem de erro ou sintoma
                </label>
                <Textarea
                  id="proxy-error"
                  rows={6}
                  maxLength={1500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Ex.: 407 Proxy Authentication Required ao conectar no navegador"
                />
                <p className="mt-1 text-right text-xs text-muted-foreground">
                  {message.length}/1500
                </p>
              </div>
              <Button disabled={!ready || run.isPending} onClick={() => run.mutate()}>
                <Sparkles className="size-4" /> {run.isPending ? "Analisando..." : "Analisar erro"}
              </Button>
              <p className="text-xs text-muted-foreground">
                A análise é automática e usa apenas os dados técnicos do seu pedido. Sua senha nunca
                é enviada.
              </p>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-border bg-surface p-5 text-sm">
          <h2 className="font-display font-bold">Resultado</h2>
          {run.isPending ? (
            <Skeleton className="mt-4 h-48" />
          ) : analysis ? (
            <>
              <p className="mt-3 whitespace-pre-wrap leading-relaxed">{analysis}</p>
              <p className="mt-4 text-xs text-muted-foreground">
                Sugestão automática. Se o problema continuar, abra um chamado no suporte.
              </p>
            </>
          ) : (
            <p className="mt-3 border-l-2 border-border pl-3 text-muted-foreground">
              O resultado da análise aparece aqui.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
