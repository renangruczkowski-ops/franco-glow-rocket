import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, CheckCircle2, Clock3, Loader2, ShieldAlert, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { testProxyConnection } from "@/lib/proxy-fulfillment.functions";

const BLOCKED: Record<string, string> = {
  expired: "Esta proxy está vencida. O teste não é feito em proxies expiradas.",
  cancelled: "Esta proxy foi cancelada. O teste não está disponível.",
  rate_proxy:
    "Um teste acabou de ser feito nesta proxy. Aguarde alguns segundos e tente novamente.",
  rate_hour: "Limite de testes da última hora atingido. Tente novamente mais tarde.",
};
const TITLE: Record<string, string> = {
  timeout: "Tempo esgotado",
  auth: "Credencial recusada",
  refused: "Conexão recusada",
  dns: "Endereço não encontrado",
  unreachable: "Servidor indisponível",
  bad_response: "Resposta incompleta",
  incomplete: "Protocolo sem dados",
  blocked_target: "Endereço não permitido",
  service: "Falha no serviço de teste",
};

type Props = {
  subscriptionId: string;
  supplierProxyId?: string | undefined;
  label?: string;
  socks5?: boolean;
  onDone?: () => void;
  size?: "sm" | "default";
  variant?: "outline" | "default";
};

export function ProxyTestDialog({
  subscriptionId,
  supplierProxyId,
  label = "Testar proxy",
  socks5 = true,
  onDone,
  size = "sm",
  variant = "outline",
}: Props) {
  const testFn = useServerFn(testProxyConnection);
  const [open, setOpen] = useState(false);
  const [protocol, setProtocol] = useState<"http" | "socks5">("http");
  const m = useMutation({
    mutationFn: (p: "http" | "socks5") =>
      testFn({ data: { subscriptionId, supplierProxyId, protocol: p } }),
    onSettled: () => onDone?.(),
  });
  const run = (p = protocol) => {
    if (!m.isPending) m.mutate(p);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v && !m.data && !m.isPending) run();
      }}
    >
      <DialogTrigger asChild>
        <Button size={size} variant={variant}>
          <Activity className="size-4" /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Teste de proxy</DialogTitle>
          <DialogDescription>
            Conexão real feita pelo servidor da Franco usando os dados desta proxy. Você não precisa
            digitar nada.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2" role="group" aria-label="Protocolo do teste">
          {(["http", ...(socks5 ? ["socks5"] : [])] as ("http" | "socks5")[]).map((p) => (
            <Button
              key={p}
              size="sm"
              variant={protocol === p ? "default" : "outline"}
              disabled={m.isPending}
              aria-pressed={protocol === p}
              onClick={() => {
                setProtocol(p);
                run(p);
              }}
            >
              {p === "http" ? "HTTP" : "SOCKS5"}
            </Button>
          ))}
        </div>
        <div aria-live="polite" className="min-h-[140px]">
          {m.isPending ? (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
              <Loader2 className="size-8 animate-spin text-brand-light" />
              <p className="font-semibold">Testando proxy…</p>
              <p className="text-xs text-muted-foreground">
                Conectando via {protocol.toUpperCase()} e consultando o IP de saída. Leva até 12
                segundos.
              </p>
            </div>
          ) : m.isError ? (
            <Result
              tone="fail"
              title="Falha no serviço de teste"
              text="Não foi possível concluir o teste agora."
            />
          ) : m.data?.blocked ? (
            <Result
              tone={m.data.blocked.startsWith("rate") ? "wait" : "fail"}
              title={m.data.blocked.startsWith("rate") ? "Aguarde um pouco" : "Teste indisponível"}
              text={BLOCKED[m.data.blocked]}
            />
          ) : m.data && m.data.results.length === 0 ? (
            <Result
              tone="wait"
              title="Nada para testar"
              text="Nenhum acesso entregue para esta proxy ainda."
            />
          ) : m.data ? (
            <div className="space-y-2">
              {m.data.results.map((t, i) =>
                t.ok ? (
                  <div key={t.id} className="rounded-md border border-success/50 bg-success/10 p-3">
                    <p className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="size-4 text-success" />{" "}
                      {m.data!.results.length > 1 ? `Proxy ${i + 1}: ` : ""}Proxy funcionando
                    </p>
                    <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-muted-foreground">IP de saída</dt>
                      <dd className="break-all font-mono">{t.exitIp}</dd>
                      <dt className="text-muted-foreground">Protocolo testado</dt>
                      <dd>{t.protocol.toUpperCase()}</dd>
                      <dt className="text-muted-foreground">Tempo de resposta</dt>
                      <dd>
                        {t.latencyMs} ms{" "}
                        <span className="text-muted-foreground">
                          (uma requisição; não é velocidade de internet)
                        </span>
                      </dd>
                    </dl>
                  </div>
                ) : (
                  <div
                    key={t.id}
                    className="rounded-md border border-destructive/50 bg-destructive/10 p-3"
                  >
                    <p className="flex items-center gap-2 font-semibold">
                      <XCircle className="size-4 text-destructive" />{" "}
                      {m.data!.results.length > 1 ? `Proxy ${i + 1}: ` : ""}
                      {TITLE[t.code] ?? "Sem conexão"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t.error} Protocolo testado: {t.protocol.toUpperCase()}.
                    </p>
                  </div>
                ),
              )}
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock3 className="size-3.5" /> Testado em{" "}
                {new Date(m.data.testedAt).toLocaleString("pt-BR")}. Localização não é exibida por
                falta de fonte confiável.
              </p>
            </div>
          ) : null}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Fechar
          </Button>
          <Button disabled={m.isPending} onClick={() => run()}>
            Testar novamente
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Result({
  tone,
  title,
  text,
}: {
  tone: "fail" | "wait";
  title: string;
  text?: string | undefined;
}) {
  return (
    <div
      className={`flex gap-3 rounded-md border p-3 ${tone === "fail" ? "border-destructive/50 bg-destructive/10" : "border-warning/50 bg-warning/10"}`}
    >
      {tone === "fail" ? (
        <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
      ) : (
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
      )}
      <div>
        <p className="font-semibold">{title}</p>
        {text && <p className="mt-1 text-xs text-muted-foreground">{text}</p>}
      </div>
    </div>
  );
}
