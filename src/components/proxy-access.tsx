import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Eye, EyeOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  revealProxyCredentials,
  listProxyConnectionTests,
} from "@/lib/proxy-fulfillment.functions";
import { syncProxySubscription } from "@/lib/proxy-sync.functions";
import { ProxyTestDialog } from "@/components/proxy-test-dialog";

type Cred = {
  host?: string | null;
  ip?: string | null;
  port_http?: number | null;
  port_socks5?: number | null;
  username?: string | null;
  password?: string | null;
  protocol?: string | null;
  status?: string | null;
  expires_at?: string | null;
  proxy_string?: string | null;
  proxy_string_socks5?: string | null;
  port?: number | null;
};

function copy(v: string) {
  void navigator.clipboard.writeText(v).then(
    () => toast.success("Copiado."),
    () => toast.error("Não foi possível copiar."),
  );
}

function connectionText(v: Cred) {
  const lines: [string, unknown][] = [
    ["Host", v.host],
    ["IP", v.ip],
    ["Porta HTTP", v.port_http ?? v.port],
    ["Porta SOCKS5", v.port_socks5],
    ["Usuário", v.username],
    ["Senha", v.password],
    ["Linha HTTP", v.proxy_string],
    ["Linha SOCKS5", v.proxy_string_socks5],
  ];
  return lines
    .filter(([, val]) => val != null && val !== "")
    .map(([k, val]) => `${k}: ${String(val)}`)
    .join("\n");
}

function Field({
  label,
  value,
  secret,
}: {
  label: string;
  value: string | number | null | undefined;
  secret?: boolean;
}) {
  const [show, setShow] = useState(false);
  if (value == null || value === "") return null;
  const v = String(value);
  return (
    <div className="flex items-center gap-2 border-b border-border py-2 last:border-0">
      <span className="w-24 shrink-0 text-xs text-muted-foreground">{label}</span>
      <code className="min-w-0 flex-1 truncate font-mono text-xs">
        {secret && !show ? "••••••••" : v}
      </code>
      {secret && (
        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label={show ? "Esconder senha" : "Mostrar senha"}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        className="size-8"
        aria-label={`Copiar ${label}`}
        onClick={() => copy(v)}
      >
        <Copy className="size-4" />
      </Button>
    </div>
  );
}

export function ProxyAccess({
  subscriptionId,
  kind,
  hasSupplier,
  isQa,
  onSynced,
}: {
  subscriptionId: string;
  kind: string;
  hasSupplier: boolean;
  isQa: boolean;
  onSynced: () => void;
}) {
  const reveal = useServerFn(revealProxyCredentials);
  const sync = useServerFn(syncProxySubscription);
  const [creds, setCreds] = useState<{ id: string; value: Cred }[] | null>(null);
  const load = useMutation({
    mutationFn: () => reveal({ data: { subscriptionId } }),
    onSuccess: (r) => setCreds(r as never),
    onError: (e: Error) => toast.error(e.message),
  });
  const historyFn = useServerFn(listProxyConnectionTests);
  const history = useQuery({
    queryKey: ["proxy-tests", subscriptionId],
    queryFn: () => historyFn({ data: { subscriptionId } }),
    enabled: !isQa && hasSupplier && kind !== "residential",
  });
  const syncM = useMutation({
    mutationFn: () => sync({ data: { subscriptionId } }),
    onSuccess: () => {
      toast.success("Dados atualizados com o fornecedor.");
      setCreds(null);
      onSynced();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isQa || !hasSupplier)
    return (
      <p className="mt-3 border-l-2 border-border pl-3 text-muted-foreground">
        Dados de acesso indisponíveis. Eles aparecem aqui assim que a entrega for confirmada.
      </p>
    );
  if (kind === "residential")
    return (
      <p className="mt-3 border-l-2 border-border pl-3 text-muted-foreground">
        Pacote residencial contratado. A geração de acesso por país, cidade e provedor ainda não
        está disponível pela integração; nossa equipe envia os dados pelo suporte.
      </p>
    );

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {!creds && (
          <Button size="sm" disabled={load.isPending} onClick={() => load.mutate()}>
            Mostrar dados de acesso
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={syncM.isPending}
          onClick={() => syncM.mutate()}
        >
          <RefreshCw className="size-4" /> Atualizar status
        </Button>
        <ProxyTestDialog
          subscriptionId={subscriptionId}
          label="Testar todas"
          onDone={() => void history.refetch()}
        />
      </div>
      {creds &&
        (creds.length === 0 ? (
          <p className="mt-3 text-muted-foreground">Nenhum acesso entregue ainda.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {creds.map((c, i) => (
              <div key={c.id} className="rounded-md border border-border bg-background px-3 py-1">
                <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <p className="text-xs font-bold">
                    Proxy {i + 1}
                    {c.value.status
                      ? ` · ${c.value.status === "active" ? "ativo" : c.value.status}`
                      : ""}
                    {c.value.expires_at
                      ? ` · vence ${new Date(c.value.expires_at).toLocaleDateString("pt-BR")}`
                      : ""}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <ProxyTestDialog
                      subscriptionId={subscriptionId}
                      supplierProxyId={c.id}
                      socks5={Boolean(c.value.port_socks5)}
                      onDone={() => void history.refetch()}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8"
                      onClick={() => copy(connectionText(c.value))}
                    >
                      <Copy className="size-4" /> Copiar configuração
                    </Button>
                  </div>
                </div>
                <Field label="Host" value={c.value.host} />
                <Field label="IP" value={c.value.ip} />
                <Field label="Porta HTTP" value={c.value.port_http ?? c.value.port} />
                <Field label="Porta SOCKS5" value={c.value.port_socks5} />
                <Field label="Usuário" value={c.value.username} />
                <Field label="Senha" value={c.value.password} secret />
                <Field label="Linha HTTP" value={c.value.proxy_string} secret />
                <Field label="Linha SOCKS5" value={c.value.proxy_string_socks5} secret />
              </div>
            ))}
          </div>
        ))}
      <div className="mt-5">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
          Histórico de testes de conexão
        </p>
        {history.isLoading ? (
          <p className="mt-2 text-xs text-muted-foreground">Carregando…</p>
        ) : !history.data?.length ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Nenhum teste feito ainda. Use "Testar proxy".
          </p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-md border border-border">
            <table className="w-full min-w-[520px] text-xs">
              <thead className="bg-muted/40 text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Resultado</th>
                  <th className="px-3 py-2">Protocolo</th>
                  <th className="px-3 py-2">IP detectado</th>
                  <th className="px-3 py-2">Tempo</th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((h) => (
                  <tr key={h.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-3 py-2">
                      {new Date(h.created_at).toLocaleString("pt-BR")}
                    </td>
                    <td className="px-3 py-2">
                      {h.ok ? (
                        <span className="font-bold text-primary">Funcionando</span>
                      ) : (
                        <span className="text-destructive" title={h.error ?? ""}>
                          Falhou{h.error ? ` · ${h.error}` : ""}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">{h.protocol ? h.protocol.toUpperCase() : "HTTP"}</td>
                    <td className="break-all px-3 py-2 font-mono">{h.exit_ip ?? "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {h.latency_ms != null ? `${(h.latency_ms / 1000).toFixed(1)} s` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
