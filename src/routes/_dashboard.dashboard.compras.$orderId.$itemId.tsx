import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { MobileDelivery } from "@/components/mobile-delivery";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyOrderItemUnits, revealMyUnitField } from "@/lib/order-delivery.functions";
import { copyText } from "@/lib/delivery-fields";
import { orderStatusLabel } from "@/lib/order-labels";
import { useCustomerPortal } from "@/lib/use-customer-portal";
import { courtesyOf } from "@/lib/courtesy";
import { CourtesyBanner } from "@/components/courtesy-banner";

export const Route = createFileRoute("/_dashboard/dashboard/compras/$orderId/$itemId")({
  head: () => ({
    meta: [
      { title: "Unidades entregues | Franco Contingência" },
      { name: "description", content: "Consulte as unidades entregues do produto comprado." },
      { property: "og:title", content: "Unidades entregues | Franco Contingência" },
      { property: "og:description", content: "Unidades entregues de uma compra na sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UnitsPage,
});

type Ctx = { orderId: string; orderItemId: string; unit: number };

function Cell({
  ctx,
  label,
  value,
  secret,
}: {
  ctx: Ctx;
  label: string;
  value: string | null;
  secret: boolean;
}) {
  const reveal = useServerFn(revealMyUnitField);
  const [shown, setShown] = useState<string | null>(secret ? null : value);
  // Qual ação está esperando o servidor (só ações com busca protegida travam a espera).
  const [busy, setBusy] = useState<null | "reveal" | "copy">(null);
  // Protegidos sempre vêm do servidor, que confere o dono a cada chamada.
  const fetchValue = async (kind: "reveal" | "copy") => {
    if (!secret) return value ?? "";
    setBusy(kind);
    try {
      return (await reveal({ data: { ...ctx, label } })).value;
    } finally {
      setBusy(null);
    }
  };
  const copy = async () => {
    try {
      const v = shown ?? (await fetchValue("copy"));
      if (await copyText(v)) toast.success(`${label} copiado.`);
      else toast.error("Não foi possível copiar.");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const url = shown && /^https?:\/\/\S+$/i.test(shown.trim()) ? shown.trim() : null;
  return (
    <div className="flex min-w-0 items-start gap-1">
      <code className="max-h-24 min-w-0 flex-1 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-xs">
        {shown ?? "••••••••"}
      </code>
      {url && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 shrink-0"
          asChild
          aria-label={`Abrir ${label}`}
        >
          <a href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-3.5" />
          </a>
        </Button>
      )}
      {secret && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 shrink-0"
          disabled={busy !== null}
          aria-label={shown ? `Ocultar ${label}` : `Revelar ${label}`}
          onClick={async () => {
            if (shown) {
              setShown(null);
              return;
            }
            try {
              setShown(await fetchValue("reveal"));
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        >
          {busy === "reveal" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : shown ? (
            <EyeOff className="size-3.5" />
          ) : (
            <Eye className="size-3.5" />
          )}
        </Button>
      )}
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7 shrink-0"
        disabled={busy !== null}
        aria-label={`Copiar ${label}`}
        onClick={copy}
      >
        {busy === "copy" ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <Copy className="size-3.5" />
        )}
      </Button>
    </div>
  );
}

/**
 * Caixa "Todas as contas": conteúdo integral de todas as unidades da compra, no formato original do lote,
 * protegido até revelar. Revelar e copiar buscam cada unidade no servidor, que confere o dono a cada chamada.
 */
function AllUnitsBox({
  orderId,
  orderItemId,
  units,
  unitSeparator,
  filtered,
  total,
  fileBase,
}: {
  orderId: string;
  orderItemId: string;
  units: number[];
  unitSeparator: string | null;
  filtered: boolean;
  total: number;
  fileBase: string;
}) {
  const reveal = useServerFn(revealMyUnitField);
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "reveal" | "copy" | "download">(null);
  // Exibição ao comprador: sempre uma linha em branco entre unidades (o `###` legado não é mostrado).
  void unitSeparator;
  const fetchAll = async () => {
    const parts: string[] = [];
    for (const unit of units)
      parts.push(
        (await reveal({ data: { orderId, orderItemId, unit, label: "Conteúdo original" } })).value,
      );
    return parts.join("\n\n");
  };
  const onReveal = async () => {
    if (shown !== null) {
      setShown(null);
      return;
    }
    setBusy("reveal");
    try {
      setShown(await fetchAll());
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const onCopy = async () => {
    setBusy("copy");
    try {
      const text = shown ?? (await fetchAll());
      if (await copyText(text))
        toast.success(
          filtered
            ? `Conteúdo copiado: ${units.length} de ${total} unidades (somente o resultado da pesquisa).`
            : "Conteúdo completo copiado.",
        );
      else toast.error("Não foi possível copiar.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  // Arquivo gerado no navegador a partir dos dados autorizados pelo servidor; nenhum endereço público é criado.
  const onDownload = async () => {
    setBusy("download");
    try {
      const text = shown ?? (await fetchAll());
      const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${fileBase}${filtered ? "-filtrado" : ""}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success(
        filtered
          ? `Arquivo baixado: ${units.length} de ${total} unidades (somente o resultado da pesquisa).`
          : "Arquivo com todos os dados baixado.",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="font-display text-lg font-semibold">Todas as contas</h2>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null || !units.length}
            onClick={onReveal}
          >
            {busy === "reveal" ? (
              <Loader2 className="animate-spin" />
            ) : shown !== null ? (
              <EyeOff />
            ) : (
              <Eye />
            )}
            {shown !== null ? "Ocultar" : "Revelar"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null || !units.length}
            onClick={onCopy}
          >
            {busy === "copy" ? <Loader2 className="animate-spin" /> : <Copy />}
            {filtered ? `Copiar tudo (${units.length} filtradas)` : "Copiar tudo"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null || !units.length}
            onClick={onDownload}
          >
            {busy === "download" ? <Loader2 className="animate-spin" /> : <Download />}
            {filtered ? `Baixar dados (${units.length} filtradas)` : "Baixar dados"}
          </Button>
        </div>
      </div>
      <p className="border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
        Copiar tudo e Baixar dados incluem os dados protegidos completos{" "}
        {filtered
          ? "somente das unidades do resultado da pesquisa"
          : "de todas as unidades entregues nesta compra"}
        .
      </p>
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] px-4 py-3 font-mono text-xs">
        {shown ?? "••••••••"}
      </pre>
    </div>
  );
}

/** Copia uma unidade completa (todos os campos, no formato original); o servidor confere o dono. */
function CopyUnit({ ctx }: { ctx: Ctx }) {
  const reveal = useServerFn(revealMyUnitField);
  const [busy, setBusy] = useState(false);
  const copy = async () => {
    setBusy(true);
    try {
      const v = (await reveal({ data: { ...ctx, label: "Conteúdo original" } })).value;
      if (await copyText(v)) toast.success(`Unidade ${ctx.unit + 1} copiada.`);
      else toast.error("Não foi possível copiar.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      disabled={busy}
      aria-label={`Copiar unidade ${ctx.unit + 1}`}
      onClick={copy}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Copy />}Unidade
    </Button>
  );
}

function UnitsPage() {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    setDemo(new URLSearchParams(window.location.search).get("demo") === "1");
  }, []);
  return demo ? <MobileDemo /> : <RealUnitsPage />;
}

/** Simulação local (?demo=1): dados fictícios só na tela, nada é buscado nem gravado. */
const DEMO_RAW = [
  "100000000000001 | conta.ficticia1@exemplo.com | SenhaEmail#1 | SenhaPerfil@1 | ABCDEFGHIJKLMNOP | " +
    '[{"name":"c_user","value":"100000000000001","domain":".exemplo.com"},'.repeat(8) +
    " | https://exemplo.com/acesso1",
  "100000000000002 | conta.ficticia2@exemplo.com | SenhaEmail#2 | SenhaPerfil@2 | QRSTUVWXYZABCDEF | " +
    '[{"name":"xs","value":"30:ficticio","domain":".exemplo.com"},'.repeat(6) +
    " | https://exemplo.com/acesso2",
];
const DEMO_LABELS = [
  "ID",
  "E-mail",
  "Senha do e-mail",
  "Senha do perfil",
  "Código 2FA",
  "Cookies",
  "Acesso ao e-mail",
];
const DEMO_SECRET = new Set(["Senha do e-mail", "Senha do perfil", "Código 2FA", "Cookies"]);
function MobileDemo() {
  const raw =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("n") === "1"
      ? DEMO_RAW.slice(0, 1)
      : DEMO_RAW;
  const parts = raw.map((r) => r.split(" | "));
  const units = parts.map((p, index) => ({
    index,
    structured: true,
    fields: DEMO_LABELS.map((label, j) => ({
      label,
      secret: DEMO_SECRET.has(label),
      value: DEMO_SECRET.has(label) ? null : p[j]!,
    })),
  }));
  return (
    <div className="space-y-4">
      <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
        Simulação com dados fictícios. Nada é gravado.
      </p>
      <h1 className="font-display text-2xl font-bold">Perfil fictício de demonstração</h1>
      <div className="pb-56">
        <MobileDelivery
          units={units}
          total={units.length}
          filtered={false}
          noun="Perfil"
          fileBase="pedido-demo"
          fetchValue={async (u, label) => {
            await new Promise((r) => setTimeout(r, 300));
            return label === "Conteúdo original"
              ? DEMO_RAW[u]!
              : parts[u]![DEMO_LABELS.indexOf(label)]!;
          }}
        />
      </div>
    </div>
  );
}

const fmtDay = (s: string) =>
  new Date(s).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const fmtDayTime = (s: string) =>
  new Date(s)
    .toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
    .replace(", ", " às ");

type UnitInfo = {
  index: number;
  status: "replacement" | "original";
  id: string | null;
  name: string | null;
  replaces: { id: string; name: string } | null;
};
type OldUnit = { id: string; name: string; label: string; reason: string };

/** Resumo da troca: o que chegou, quando, o que substitui e o que continua valendo — sem expor links. */
function ReplacementSummary({
  replacedAt,
  deliveredAt,
  info,
  expired,
}: {
  replacedAt: string | null;
  deliveredAt: string | null;
  info: UnitInfo[];
  expired: OldUnit[];
}) {
  const fresh = info.filter((x) => x.status === "replacement");
  const kept = info.filter((x) => x.status === "original");
  const plural = (n: number) => `${n} ${n === 1 ? "BM" : "BMS"}`;
  return (
    <section
      aria-label="Resumo da troca"
      className="overflow-hidden rounded-xl border-2 border-primary/50 bg-surface"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-primary/10 px-4 py-3">
        <RefreshCw className="size-5 text-primary" />
        <h2 className="font-display text-lg font-bold">
          Troca realizada · {plural(fresh.length)} {fresh.length === 1 ? "reposta" : "repostas"}
        </h2>
        {replacedAt && (
          <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">
            {fmtDayTime(replacedAt)}
          </span>
        )}
      </div>
      <div className="grid gap-4 p-4 md:grid-cols-3">
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-primary">
            <Sparkles className="size-3.5" />
            Novas BMS · use estas
          </p>
          <p className="text-xs text-muted-foreground">
            {replacedAt ? `Enviadas em ${fmtDayTime(replacedAt)}` : "Reposição enviada"}
          </p>
          {fresh.map((x) => (
            <div key={x.index} className="rounded-lg border border-primary/40 bg-primary/5 p-2.5">
              <p className="font-mono text-sm font-bold">{x.id ?? `Unidade ${x.index + 1}`}</p>
              {x.name && <p className="text-xs">{x.name}</p>}
              {x.replaces && (
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <ArrowRight className="size-3 shrink-0" />
                  substitui {x.replaces.name}
                </p>
              )}
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-success">
            <CheckCircle2 className="size-3.5" />
            Continuam válidas
          </p>
          <p className="text-xs text-muted-foreground">
            {deliveredAt ? `Entregues em ${fmtDayTime(deliveredAt)}` : "Entrega original"}
          </p>
          {kept.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Todas as BMS deste pedido foram trocadas.
            </p>
          ) : (
            kept.map((x) => (
              <div key={x.index} className="rounded-lg border border-success/40 bg-success/5 p-2.5">
                <p className="font-mono text-sm font-bold">{x.id ?? `Unidade ${x.index + 1}`}</p>
                {x.name && <p className="text-xs">{x.name}</p>}
              </div>
            ))
          )}
        </div>
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-destructive">
            <XCircle className="size-3.5" />
            Substituídas · não use mais
          </p>
          <p className="text-xs text-muted-foreground">
            {replacedAt ? `Trocadas em ${fmtDayTime(replacedAt)}` : "Trocadas"}
          </p>
          {expired.map((old) => (
            <div
              key={old.id}
              className="rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 opacity-80"
            >
              <p className="font-mono text-sm font-bold line-through decoration-destructive/70">
                {old.id}
              </p>
              <p className="text-xs line-through decoration-destructive/50">{old.name}</p>
              <p className="mt-1 text-xs font-semibold text-destructive">{old.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function RealUnitsPage() {
  const { orderId, itemId } = Route.useParams();
  const fn = useServerFn(getMyOrderItemUnits);
  const revealFn = useServerFn(revealMyUnitField);
  const portal = useCustomerPortal();
  const q = useQuery({
    queryKey: ["my-order-item-units", orderId, itemId],
    queryFn: () => fn({ data: { orderId, orderItemId: itemId } }),
    staleTime: 0,
    retry: false,
  });
  const [search, setSearch] = useState("");
  const portalOrder = portal.data?.orders?.find((o) => o.id === orderId);
  const orderNumber = portalOrder?.order_number;
  const gift = courtesyOf(portalOrder?.benefit_snapshot);
  // Identificação pelo item comprado, não pelo nome nem por um modelo posicional.
  const productId = portal.data?.items?.find(
    (item) => item.id === itemId && item.order_id === orderId,
  )?.product_id;
  const namedGoogleAccount = productId === 223;
  const it = q.data?.item;
  const o = q.data?.order;
  const closed = !!o && ["cancelled", "refunded", "charged_back"].includes(o.status);
  const notice = !o
    ? ""
    : closed
      ? `Pedido ${orderStatusLabel(o.status).toLowerCase()}. Não há dados de entrega para consultar neste pedido.`
      : it?.inconsistent
        ? "Os dados desta entrega ainda não estão disponíveis. Entre em contato com o suporte."
        : o.paymentStatus !== "confirmed"
          ? "Os dados digitais serão disponibilizados após a confirmação do pagamento e a conclusão da entrega."
          : "Pagamento confirmado. Seus dados digitais estão aguardando entrega.";
  // Colunas: rótulos reais na ordem em que aparecem (formato confirmado ou "Rótulo: valor").
  const cols: string[] = [];
  for (const u of it?.units ?? [])
    for (const f of u.fields) if (!cols.includes(f.label)) cols.push(f.label);
  const hasRaw = (it?.units ?? []).some((u) => !u.structured);
  // Pesquisa por ID: filtra pelos valores visíveis (protegidos ficam fora da busca até serem revelados).
  const term = search.trim().toLowerCase();
  // Troca: BMS novas primeiro, depois as que continuam válidas; cada linha mostra ID, nome e data de envio.
  const info = new Map((it?.unitInfo ?? []).map((x) => [x.index, x]));
  const rank = (i: number) => (info.get(i)?.status === "replacement" ? 0 : 1);
  const unitLabel = (i: number) => {
    const x = info.get(i);
    if (!x) return null;
    const isNew = x.status === "replacement";
    const when = isNew ? it?.replacedAt : it?.deliveredAt;
    return {
      isNew,
      title: `${isNew ? "Nova BM" : "BM"} · ${x.id ?? `unidade ${i + 1}`}`,
      name: x.name,
      tag: `${isNew ? "Reposição" : "Entregue"}${when ? ` em ${fmtDay(when)}` : ""}${isNew && x.replaces ? ` · substitui ${x.replaces.name}` : ""}`,
    };
  };
  const shown = (it?.units ?? [])
    .map((u, i) => ({ u, i }))
    .filter(
      ({ u, i }) =>
        !term ||
        u.fields.some((f) => !f.secret && f.value?.toLowerCase().includes(term)) ||
        (info.get(i)?.id ?? "").includes(term) ||
        (info.get(i)?.name ?? "").toLowerCase().includes(term),
    )
    .sort((a, b) => rank(a.i) - rank(b.i) || a.i - b.i);

  return (
    <div className="space-y-5">
      <Button asChild variant="outline" size="sm">
        <Link to="/dashboard/pedidos">
          <ArrowLeft />
          Voltar para Minhas compras
        </Link>
      </Button>
      {q.isLoading ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <p className="text-sm text-destructive">
          {(q.error as Error).message || "Não foi possível carregar agora."}
        </p>
      ) : (
        it && (
          <>
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-bold break-words">{it.productName}</h1>
              <p className="text-sm text-muted-foreground">
                Pedido #{orderNumber ?? "—"} · {it.quantity}{" "}
                {it.quantity === 1 ? "unidade" : "unidades"}
                {it.format?.unitType ? ` · ${it.format.unitType}` : ""}
                {it.deliveredAt ? ` · entregue em ${fmtDayTime(it.deliveredAt)}` : ""}
                {it.replacedAt ? ` · reposição em ${fmtDayTime(it.replacedAt)}` : ""}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Dados exclusivos da sua conta. Não compartilhe senhas, tokens ou cookies.
              </p>
            </div>
            {gift && <CourtesyBanner info={gift} />}
            {!it.ready ? (
              <p className="rounded-md border border-border bg-muted/40 p-3 text-sm">{notice}</p>
            ) : (
              <>
                {it.isReplacement && (
                  <ReplacementSummary
                    replacedAt={it.replacedAt}
                    deliveredAt={it.deliveredAt}
                    info={it.unitInfo ?? []}
                    expired={it.expiredUnits ?? []}
                  />
                )}
                <div className="relative max-w-sm">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Pesquisar por ID nesta compra"
                    className="pl-8"
                    aria-label="Pesquisar por ID nesta compra"
                  />
                </div>
                {productId === 278 && (
                  <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                    <AlertTriangle className="size-4 shrink-0 text-warning" />
                    Garantia de 24 horas: confira suas contas em até 24 horas após a entrega. Depois
                    desse prazo, não há garantia para o Instagram.
                  </p>
                )}
                {productId === 279 && (
                  <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                    <AlertTriangle className="size-4 shrink-0 text-warning" />
                    Garantia de 24 horas: confira e fale com o suporte em até 24 horas após a
                    entrega para pedir troca em caso de erro. Depois desse prazo, não fazemos
                    trocas, reposição ou reembolso.
                  </p>
                )}
                {hasRaw && (
                  <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
                    <AlertTriangle className="size-4 shrink-0 text-warning" />
                    Algumas unidades ainda não têm os campos identificados. O conteúdo original está
                    preservado e protegido na coluna “Conteúdo original”.
                  </p>
                )}
                {(() => {
                  const target = `${it.format?.unitType ?? ""} ${it.productName}`;
                  const isPerfil = /perfil/i.test(target);
                  const isBm = !isPerfil && /\bbm\b/i.test(target);
                  if (isPerfil)
                    return (
                      <div className="rounded-lg border-2 border-primary bg-primary/10 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                          Ordem dos dados de cada perfil
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-primary break-words">
                          ID | EMAIL | SENHAEMAIL | SENHAPERFIL | COD2FA | COOKIES | ACESSOEMAIL |
                          ESTILO PERFIL | N PAG | E BM | SETADOS
                        </p>
                      </div>
                    );
                  if (isBm)
                    return (
                      <div className="rounded-lg border-2 border-primary bg-primary/10 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                          Ordem dos dados de cada BM
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-primary break-words">
                          ID | NOME | LINK 1 | LINK 2
                        </p>
                      </div>
                    );
                  return null;
                })()}
                {namedGoogleAccount && (
                  <p className="text-xs text-muted-foreground">
                    Os dados desta conta estão identificados pelo nome de cada campo.
                  </p>
                )}
                <div className="pb-56 md:hidden">
                  <MobileDelivery
                    units={shown.map(({ u, i }) => {
                      const l = unitLabel(i);
                      return {
                        index: i,
                        fields: u.fields,
                        structured: u.structured,
                        title: l ? `${l.title}${l.name ? ` · ${l.name}` : ""}` : undefined,
                        tag: l?.tag,
                      };
                    })}
                    total={it.units.length}
                    filtered={!!term}
                    noun={
                      /perfil/i.test(`${it.format?.unitType ?? ""} ${it.productName}`)
                        ? "Perfil"
                        : /\bbm\b/i.test(`${it.format?.unitType ?? ""} ${it.productName}`)
                          ? "BM"
                          : "Conta"
                    }
                    fileBase={`pedido-${orderNumber ?? "compra"}-${it.productName
                      .normalize("NFD")
                      .replace(/[^a-zA-Z0-9]+/g, "-")
                      .replace(/^-|-$/g, "")
                      .toLowerCase()
                      .slice(0, 40)}`}
                    fetchValue={async (unit, label) =>
                      (
                        await revealFn({
                          data: { orderId, orderItemId: it.orderItemId, unit, label },
                        })
                      ).value
                    }
                  />
                </div>
                <div className="hidden space-y-5 md:block">
                  <section className="space-y-2">
                    {!namedGoogleAccount && (
                      <p className="text-xs text-muted-foreground">
                        Conteúdo original de cada unidade, com campos separados por “
                        {it.format?.separator ?? "|"}” e uma linha em branco entre as unidades,
                        protegido até você revelar ou copiar.
                      </p>
                    )}
                    <AllUnitsBox
                      orderId={orderId}
                      orderItemId={it.orderItemId}
                      units={shown.map(({ i }) => i)}
                      unitSeparator={it.format?.unitSeparator ?? null}
                      filtered={!!term}
                      total={it.units.length}
                      fileBase={`pedido-${orderNumber ?? "compra"}-${it.productName
                        .normalize("NFD")
                        .replace(/[^a-zA-Z0-9]+/g, "-")
                        .replace(/^-|-$/g, "")
                        .toLowerCase()
                        .slice(0, 40)}`}
                    />
                  </section>
                  <div>
                    <h2 className="font-display text-lg font-semibold">
                      Dados separados por campo
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Copie só o campo que precisar: cada coluna tem seu próprio botão de copiar.
                    </p>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                    <table className="w-max min-w-full text-sm">
                      <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          {info.size > 0 && <th className="px-3 py-2">BM</th>}
                          {cols.map((c) => (
                            <th key={c} className="px-3 py-2 whitespace-nowrap">
                              {c}
                            </th>
                          ))}
                          {hasRaw && <th className="px-3 py-2">Conteúdo original</th>}
                          <th className="px-3 py-2">Copiar</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shown.map(({ u, i }) => {
                          const ctx = { orderId, orderItemId: it.orderItemId, unit: i };
                          return (
                            <tr key={i} className="border-t border-border align-top">
                              <td className="px-3 py-2 font-semibold text-primary">{i + 1}</td>
                              {info.size > 0 &&
                                (() => {
                                  const l = unitLabel(i);
                                  return (
                                    <td className="min-w-56 px-3 py-2">
                                      {l && (
                                        <>
                                          <p className="font-mono text-xs font-semibold">
                                            {info.get(i)?.id ?? "—"}
                                          </p>
                                          {l.name && <p className="text-xs">{l.name}</p>}
                                          <span
                                            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${l.isNew ? "bg-primary/15 text-primary" : "bg-success/15 text-success"}`}
                                          >
                                            {l.tag}
                                          </span>
                                        </>
                                      )}
                                    </td>
                                  );
                                })()}
                              {cols.map((c) => {
                                const f = u.fields.find((x) => x.label === c);
                                return (
                                  <td key={c} className="w-56 max-w-72 px-3 py-2">
                                    {f ? (
                                      <Cell
                                        ctx={ctx}
                                        label={f.label}
                                        value={f.value}
                                        secret={f.secret}
                                      />
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </td>
                                );
                              })}
                              {hasRaw && (
                                <td className="w-64 px-3 py-2">
                                  {u.structured ? (
                                    <span className="text-muted-foreground">—</span>
                                  ) : (
                                    <Cell ctx={ctx} label="Conteúdo original" value={null} secret />
                                  )}
                                </td>
                              )}
                              <td className="px-3 py-2">
                                <CopyUnit ctx={ctx} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </>
        )
      )}
    </div>
  );
}
