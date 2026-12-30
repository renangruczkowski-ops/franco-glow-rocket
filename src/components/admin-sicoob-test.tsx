import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  simulateSicoobSandboxPayment,
  checkSicoobTest,
  registerSicoobWebhook,
  sicoobStatus,
  startSicoobTest,
} from "@/lib/sicoob.functions";

const TEST_PRODUCTS = [
  { id: 198, name: "[TESTE] Perfil Facebook aquecido" },
  { id: 199, name: "[TESTE] Perfil Instagram antigo" },
];

type Started = Awaited<ReturnType<typeof startSicoobTest>>;
type Checked = Awaited<ReturnType<typeof checkSicoobTest>>;

/** Admin → Integrações: teste ponta a ponta do PIX Sicoob (somente ambiente de teste). */
export function SicoobCard() {
  const fetchStatus = useServerFn(sicoobStatus);
  const start = useServerFn(startSicoobTest);
  const check = useServerFn(checkSicoobTest);
  const register = useServerFn(registerSicoobWebhook);
  const simulate = useServerFn(simulateSicoobSandboxPayment);
  const { data, isLoading } = useQuery({
    queryKey: ["sicoob-status"],
    queryFn: () => fetchStatus(),
  });
  const [productId, setProductId] = useState(198);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState<Started | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);

  if (isLoading) return <Skeleton className="h-28 w-full" />;
  if (!data) return null;
  const ready = data.sandboxConfigured && data.pixKeyConfigured;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <p className="font-display text-lg font-semibold">Sicoob — PIX</p>
      <p className="text-sm text-muted-foreground">
        Teste completo: cobrança, QR Code, confirmação, pedido pago, baixa de estoque e entrega.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant="outline">
          {data.environment === "production" ? "Ambiente real (ponte)" : "Ambiente de testes"}
        </Badge>
        <Badge variant={ready ? "default" : "secondary"}>
          {ready ? "Credenciais OK" : "Credenciais pendentes"}
        </Badge>
        <Badge variant={data.webhookTokenConfigured ? "default" : "secondary"}>
          {data.webhookTokenConfigured ? "Aviso automático pronto" : "Aviso automático pendente"}
        </Badge>
        <Badge variant={data.checkoutMode === "off" ? "secondary" : "destructive"}>
          {data.checkoutMode === "all"
            ? "PRODUÇÃO: checkout real ligado para todos"
            : data.checkoutMode === "admin"
              ? "PRODUÇÃO: checkout real só para Admin"
              : "PRODUÇÃO: checkout real desligado"}
        </Badge>
      </div>
      <div className="mt-4 rounded-md border border-destructive/40 p-3 text-sm">
        <p className="font-semibold">PRODUÇÃO (dinheiro real)</p>
        <p className="text-muted-foreground">
          Sem simulação. O pedido só vira PAGO quando o Sicoob confirma o PIX.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          disabled={busy || !data.bridgeConfigured || !data.webhookTokenConfigured}
          onClick={() =>
            void run(async () => {
              await register({
                data: { baseUrl: window.location.origin, environment: "production" },
              });
              toast.success("Aviso automático de PRODUÇÃO cadastrado no Sicoob.");
            })
          }
        >
          Cadastrar aviso automático (produção)
        </Button>
      </div>
      <p className="mt-4 text-sm font-semibold">TESTE (Sandbox, sem dinheiro)</p>
      {
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
              value={productId}
              onChange={(e) => setProductId(Number(e.target.value))}
            >
              {TEST_PRODUCTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={!ready || busy}
              onClick={() =>
                void run(async () => {
                  setChecked(null);
                  setStarted(
                    await start({ data: { productId, idempotencyKey: crypto.randomUUID() } }),
                  );
                })
              }
            >
              Gerar PIX de teste
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!ready || busy || !data.webhookTokenConfigured}
              onClick={() =>
                void run(async () => {
                  await register({
                    data: { baseUrl: window.location.origin, environment: "sandbox" },
                  });
                  toast.success("Aviso automático cadastrado no Sicoob.");
                })
              }
            >
              Cadastrar aviso automático
            </Button>
          </div>
          {started && (
            <div className="space-y-2 rounded-md border border-border p-3 text-sm">
              <p>
                Pedido #{started.orderNumber} · R$ {(started.amountCents / 100).toFixed(2)} ·
                Sicoob: {started.status}
              </p>
              {started.copyPaste ? (
                <div className="flex gap-2">
                  <input
                    readOnly
                    className="h-9 flex-1 rounded-md border border-border bg-background px-2 font-mono text-xs"
                    value={started.copyPaste}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(started.copyPaste ?? "")
                        .then(() => toast.success("Copiado."))
                    }
                  >
                    Copiar
                  </Button>
                </div>
              ) : (
                <p className="text-muted-foreground">O Sicoob não devolveu o Copia e Cola.</p>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(async () =>
                    setChecked(await check({ data: { orderId: started.orderId } })),
                  )
                }
              >
                Consultar pagamento
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="ml-2"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const r = await simulate({ data: { orderId: started.orderId } });
                    toast.success(`Simulação: ${r.result}`);
                    setChecked(await check({ data: { orderId: started.orderId } }));
                  })
                }
              >
                Simular pagamento (teste)
              </Button>
              {checked && (
                <p className="text-muted-foreground">
                  Sicoob: {checked.providerStatus ?? "—"} · Pedido: {checked.order?.status ?? "—"} ·
                  Entregues: {checked.delivered}/{checked.items}
                  {checked.error ? ` · Erro: ${checked.error}` : ""}
                </p>
              )}
            </div>
          )}
        </div>
      }
    </div>
  );
}
