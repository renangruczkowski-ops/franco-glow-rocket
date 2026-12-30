import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  createAsaasSandboxPix,
  getAsaasSandboxState,
  startAsaasSandboxOrder,
  checkAsaasSandboxOrder,
  payAsaasSandboxWithWallet,
} from "@/lib/asaas-sandbox.functions";

export const Route = createFileRoute("/_admin/admin/asaas-sandbox")({
  head: () => ({
    meta: [{ title: "Teste PIX Asaas Sandbox | Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

const fmt = (s: string | null) =>
  s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";

function Page() {
  const stateFn = useServerFn(getAsaasSandboxState);
  const createFn = useServerFn(createAsaasSandboxPix);
  const q = useQuery({
    queryKey: ["asaas-sandbox"],
    queryFn: () => stateFn(),
    refetchInterval: 5000,
  });
  const [pix, setPix] = useState<{ paymentId: string; image: string; copyPaste: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      setPix(await createFn());
      q.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao criar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 p-6">
      <div>
        <Badge variant="outline">SANDBOX — sem dinheiro real</Badge>
        <h1 className="mt-2 text-2xl font-bold">Teste PIX Asaas (Sandbox)</h1>
        <p className="text-sm text-muted-foreground">
          Isolado: não cria pedidos, não mexe em estoque, entregas ou saldos.
        </p>
        {q.isError ? (
          <div className="mt-2">
            <QueryErrorState
              error={q.error}
              onRetry={() => void q.refetch()}
              retrying={q.isFetching}
              what="o estado do Sandbox"
            />
          </div>
        ) : (
          <p className="mt-1 text-sm">
            Token do webhook:{" "}
            {q.isLoading
              ? "carregando…"
              : q.data?.tokenConfigured
                ? "configurado"
                : "não configurado"}
          </p>
        )}
      </div>
      <Button onClick={create} disabled={busy}>
        {busy ? "Gerando…" : "Gerar PIX de teste (R$ 5,00)"}
      </Button>
      {pix && (
        <div className="rounded-lg border p-4 space-y-3 max-w-md">
          <p className="text-sm">
            Cobrança sandbox: <code>{pix.paymentId}</code>
          </p>
          <img
            src={`data:image/png;base64,${pix.image}`}
            alt="QR Code PIX sandbox"
            className="h-56 w-56 rounded bg-card"
          />
          <textarea
            readOnly
            value={pix.copyPaste}
            className="w-full rounded border bg-background p-2 text-xs"
            rows={4}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              navigator.clipboard.writeText(pix.copyPaste);
              toast.success("Copiado");
            }}
          >
            Copiar PIX Copia e Cola
          </Button>
        </div>
      )}
      <OrderTest />
      <section>
        <h2 className="font-semibold">Testes</h2>
        <ul className="text-sm space-y-1">
          {q.data?.tests.map((t) => (
            <li key={t.id}>
              <code>{t.asaas_payment_id ?? "—"}</code> · {t.status} · confirmações:{" "}
              {t.confirm_count} · {fmt(t.confirmed_at)}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="font-semibold">Eventos do webhook</h2>
        <ul className="text-sm space-y-1">
          {q.data?.log.map((l) => (
            <li key={l.id}>
              {fmt(l.received_at)} · {l.event_type ?? "—"} · {l.outcome}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

type View = {
  result?: string | null;
  providerStatus?: string | null;
  order: {
    order_number: number;
    status: string;
    payment_status: string;
    payment_method: string;
    total_cents: number;
  } | null;
  deliveries: Array<{ status: string; delivery_reference: string | null }>;
  attempts: Array<{ status: string; external_reference: string }>;
};

function OrderTest() {
  const startFn = useServerFn(startAsaasSandboxOrder);
  const checkFn = useServerFn(checkAsaasSandboxOrder);
  const walletFn = useServerFn(payAsaasSandboxWithWallet);
  const [key] = useState(() => crypto.randomUUID());
  const [pix, setPix] = useState<{
    orderId: string;
    orderNumber: number;
    paymentId: string;
    image: string;
    copyPaste: string;
    expiresAt: number;
  } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [wallet, setWallet] = useState<View | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (name: string, f: () => Promise<void>) => {
    setBusy(name);
    setErr(null);
    try {
      await f();
    } catch (e) {
      const m = e instanceof Error ? e.message : "Falha.";
      setErr(m);
      toast.error(m);
    } finally {
      setBusy(null);
    }
  };
  const show = (v: View) => (
    <div className="text-sm space-y-1">
      <p>
        Pedido #{v.order?.order_number} · status <b>{v.order?.status}</b> · pagamento{" "}
        {v.order?.payment_status} · {v.order?.payment_method}
      </p>
      <p>
        Entregas:{" "}
        {v.deliveries.length
          ? v.deliveries.map((d) => `${d.status} (${d.delivery_reference ?? "—"})`).join(", ")
          : "nenhuma"}
      </p>
      {v.result != null && (
        <p>
          Último resultado: {v.result} · Asaas: {v.providerStatus ?? "—"}
        </p>
      )}
    </div>
  );
  return (
    <section className="rounded-lg border p-4 space-y-3">
      <h2 className="font-semibold">Compra de teste pelo checkout (pedido sandbox)</h2>
      <p className="text-sm text-muted-foreground">
        Produto fictício oculto, estoque de teste e pedido em ambiente de teste. Prazo do PIX: 3
        minutos.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!!busy}
          onClick={() =>
            run("pix", async () => {
              setPix(await startFn({ data: { idempotencyKey: key } }));
              setView(null);
            })
          }
        >
          {busy === "pix" ? "Gerando…" : "Comprar com PIX (teste)"}
        </Button>
        <Button
          variant="outline"
          disabled={!!busy}
          onClick={() =>
            run("wallet", async () =>
              setWallet(await walletFn({ data: { idempotencyKey: crypto.randomUUID() } })),
            )
          }
        >
          {busy === "wallet" ? "Pagando…" : "Comprar com saldo de teste"}
        </Button>
      </div>
      {pix && (
        <div className="space-y-2 max-w-md">
          <p className="text-sm">
            Pedido #{pix.orderNumber} · cobrança <code>{pix.paymentId}</code> · vence{" "}
            {new Date(pix.expiresAt).toLocaleTimeString("pt-BR")}
          </p>
          <img
            src={`data:image/png;base64,${pix.image}`}
            alt="QR Code PIX do pedido de teste"
            className="h-48 w-48 rounded bg-card"
          />
          <textarea
            readOnly
            value={pix.copyPaste}
            className="w-full rounded border bg-background p-2 text-xs"
            rows={3}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy}
            onClick={() =>
              run("check", async () => setView(await checkFn({ data: { orderId: pix.orderId } })))
            }
          >
            Verificar pagamento
          </Button>
        </div>
      )}
      {err && (
        <p role="alert" className="text-sm text-destructive">
          {err}
        </p>
      )}
      {view && show(view)}
      {wallet && (
        <div>
          <p className="text-sm font-medium">Compra com saldo de teste:</p>
          {show(wallet)}
        </div>
      )}
    </section>
  );
}
