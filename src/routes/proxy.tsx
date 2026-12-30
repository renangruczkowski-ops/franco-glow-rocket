import { createFileRoute, Link } from "@tanstack/react-router";
import { handleIdentityRequired } from "@/lib/identity-redirect";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Globe2,
  MapPin,
  Minus,
  Network,
  Plug,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Server,
  Wifi,
  Home as HomeIcon,
  ArrowUpRight,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import {
  ProxyBanner,
  ProxyHowItWorks,
  ProxyPanelShell,
  ProxyProductStep,
  ProxyStepper,
} from "@/components/proxy-buy";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth-context";
import { brl, useProxyCatalog, WIZARD_STORAGE_KEY } from "@/lib/proxy";
import {
  clampProxyQuantity,
  PRODUCT_KIND_HINT,
  PRODUCT_KIND_LABEL,
  PRODUCT_KINDS,
  quoteKind,
  type KindPlan,
  type ProductKind,
} from "@/lib/proxy-pricing";
import { createProxyOrder } from "@/lib/proxy.functions";
import {
  checkProxyCoupon,
  getProxyCheckoutContext,
  getProxyPixStatus,
  payProxyWithPix,
  payProxyWithWallet,
} from "@/lib/proxy-checkout.functions";
import { ProxyPixPanel } from "@/components/proxy-pix-panel";
import {
  CheckoutSummary,
  PayStep,
  PurposeStep,
  QuantityStep,
  StepNav,
  type PayMethod,
} from "@/components/proxy-checkout";
import { getResidentialCountry, getResidentialCoverage } from "@/lib/proxy-geo.functions";
import { applicablePayload } from "@/lib/proxy-order-guard";
import { trackEvent } from "@/lib/analytics";
import proxyNetwork from "@/assets/proxy-network-illustration.png";

type Search = { plano: string };

export const Route = createFileRoute("/proxy")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    plano: typeof s["plano"] === "string" ? s["plano"].slice(0, 40) : "",
  }),
  head: () => ({
    meta: [
      { title: "Contratar Proxy | Franco Contingência" },
      {
        name: "description",
        content:
          "Contrate Proxy IPv6, IPv4, ISP ou Residencial em quatro passos na Franco Contingência.",
      },
      { property: "og:title", content: "Proxy | Franco Contingência" },
      {
        property: "og:description",
        content: "Escolha o produto, a finalidade e a quantidade da sua proxy.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProxyPage,
});

const STEPS = ["Plano", "Finalidade", "Configuração", "Resumo"] as const;
const KIND_ICON: Record<ProductKind, typeof Server> = {
  datacenter: Server,
  residential: HomeIcon,
  isp: Wifi,
  mobile: Smartphone,
};
const KIND_EMOJI: Record<ProductKind, string> = {
  datacenter: "🖥️",
  residential: "🏠",
  isp: "📡",
  mobile: "📱",
};
const PURPOSE_EMOJI: Array<[RegExp, string]> = [
  [/social|rede|mídia|instagram|tiktok|whatsapp|facebook/i, "📱"],
  [/pesquis|busca|seo|dados|scraping|serp/i, "🔎"],
  [/anún|ads|marketing|campanha/i, "📣"],
  [/comércio|loja|e-commerce|venda|marketplace/i, "🛍️"],
  [/seguran|privac|proteç/i, "🛡️"],
  [/test|desenvolv|autom/i, "🧪"],
  [/stream|conteúdo|vídeo/i, "🎬"],
  [/jogo|game/i, "🎮"],
];
const purposeEmoji = (label: string) =>
  PURPOSE_EMOJI.find(([pattern]) => pattern.test(label))?.[1] ?? "🎯";

type Wizard = {
  step: number;
  planCode: string;
  location: string;
  protocol: string;
  purpose: string;
  quantity: number;
  devices: number;
  bandwidthMbps: number | null;
  trafficGb: number | null;
  countryId: string | null;
  periodId: string | null;
  operatorId: string | null;
  rotationId: string | null;
  targetSectionId: string | null;
};
const EMPTY: Wizard = {
  step: 0,
  planCode: "",
  location: "",
  protocol: "",
  purpose: "",
  quantity: 1,
  devices: 1,
  bandwidthMbps: null,
  trafficGb: null,
  countryId: null,
  periodId: null,
  operatorId: null,
  rotationId: null,
  targetSectionId: null,
};

/** Menor preço mostrado no cartão ("a partir de"), só com dados do plano. */
function fromPrice(p: KindPlan): { cents: number; unit: string } | null {
  if (p.product_kind === "datacenter")
    return p.price_cents == null
      ? null
      : { cents: p.price_cents, unit: `/ proxy · ${p.cycle_days} dias` };
  if (p.product_kind === "residential") {
    const t = [...p.options.traffic].sort((a, b) => a.price_cents - b.price_cents)[0];
    return t ? { cents: t.price_cents, unit: `/ ${t.gb} GB` } : null;
  }
  const per = [...p.options.periods].sort((a, b) => a.price_cents - b.price_cents)[0];
  return per ? { cents: per.price_cents, unit: `/ proxy · ${per.label}` } : null;
}

function ProxyPage() {
  const { plano } = Route.useSearch();
  const { user, loading: authLoading } = useAuth();
  const catalog = useProxyCatalog();
  const plans = (catalog.data?.plans ?? []) as KindPlan[];
  const purposes = catalog.data?.purposes ?? [];
  const kinds = PRODUCT_KINDS.filter((k) => plans.some((p) => p.product_kind === k));
  const [kind, setKind] = useState<ProductKind | null>(null);
  const [w, setW] = useState<Wizard>(EMPTY);
  const [restored, setRestored] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [completed, setCompleted] = useState<{
    id: string;
    number: number;
    delivery: string;
  } | null>(null);
  const [idem, setIdem] = useState("");
  const [restoreNotice, setRestoreNotice] = useState("");
  const create = useServerFn(createProxyOrder);
  const fetchCtx = useServerFn(getProxyCheckoutContext);
  const checkCoupon = useServerFn(checkProxyCoupon);
  const payWallet = useServerFn(payProxyWithWallet);
  const payPix = useServerFn(payProxyWithPix);
  const pixStatus = useServerFn(getProxyPixStatus);
  const [pixCharge, setPixCharge] = useState<{
    id: string;
    number: number;
    copyPaste: string;
    amountCents: number;
    expiresAt: string;
  } | null>(null);
  const [pixExpired, setPixExpired] = useState(false);
  const storageKey = `${WIZARD_STORAGE_KEY}:${user?.id ?? "visitor"}`;

  useEffect(() => {
    if (authLoading) {
      setRestored(false);
      return;
    }
    setRestored(false);
    try {
      let raw = sessionStorage.getItem(storageKey);
      // Visitante que entrou: herda a configuração montada antes do login.
      const visitorKey = `${WIZARD_STORAGE_KEY}:visitor`;
      if (!raw && user) {
        raw = sessionStorage.getItem(visitorKey);
        if (raw) sessionStorage.removeItem(visitorKey);
      }
      setW(raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY);
    } catch {
      setW(EMPTY);
    }
    setIdem(crypto.randomUUID());
    setRestored(true);
  }, [storageKey, authLoading]);
  useEffect(() => {
    if (restored && !authLoading) sessionStorage.setItem(storageKey, JSON.stringify(w));
  }, [w, restored, storageKey, authLoading]);

  const plan = plans.find((p) => p.code === w.planCode);
  const activeKind = kind ?? plan?.product_kind ?? kinds[0] ?? null;
  useEffect(() => {
    if (!catalog.isSuccess || !restored) return;
    const fromUrl = plano && plans.find((p) => p.code === plano);
    if (fromUrl && !fromUrl.unavailable_reason && w.planCode !== plano) {
      pickPlan(fromUrl);
      return;
    }
    if (w.planCode && (!plan || plan.unavailable_reason)) {
      setW(EMPTY);
      setRestoreNotice("O plano salvo não está mais disponível. Escolha outro plano.");
    }
    if (!w.planCode) {
      const first = plans.find((p) => !p.unavailable_reason);
      if (first) pickPlan(first);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog.isSuccess, restored, plano]);

  function pickPlan(p: KindPlan) {
    const o = p.options;
    const samePlan = w.planCode === p.code;
    setW((cur) => ({
      ...cur,
      planCode: p.code,
      purpose: samePlan ? cur.purpose : "",
      location: p.locations[0] ?? "",
      protocol: p.protocol_options[0]?.protocol ?? p.protocols[0] ?? "",
      devices: p.default_devices,
      quantity: clampProxyQuantity(p, samePlan ? cur.quantity : p.min_quantity),
      bandwidthMbps: o.bandwidth[0]?.mbps ?? null,
      trafficGb: o.traffic[0]?.gb ?? null,
      countryId: o.countries[0]?.id ?? null,
      periodId: o.periods[0]?.id ?? null,
      operatorId:
        o.operators.find((x) => !x.country_id || x.country_id === o.countries[0]?.id)?.id ?? null,
      rotationId: o.rotations[0]?.id ?? null,
      targetSectionId: o.target_sections[0]?.id ?? null,
    }));
    setKind(p.product_kind);
    setConfirmed(false);
    setRestoreNotice(
      samePlan ? "" : "Plano atualizado. Confira a finalidade e as opções antes de continuar.",
    );
  }

  const quote = useMemo(() => quoteKind(plan, w), [plan, w]);
  const purposeLabel = purposes.find((p) => p.code === w.purpose)?.label;
  const planOk = Boolean(plan && !plan.unavailable_reason);
  const canNext = !planOk
    ? false
    : w.step === 0
      ? true
      : w.step === 1
        ? Boolean(purposeLabel)
        : w.step === 2
          ? quote.ok
          : false;

  const checkoutCtx = useQuery({
    queryKey: ["proxy-checkout-ctx", user?.id],
    enabled: Boolean(user),
    queryFn: () => fetchCtx(),
    staleTime: 0,
  });
  const isQaPlan = Boolean(plan?.is_qa);
  const balance = !user
    ? null
    : checkoutCtx.data
      ? isQaPlan
        ? checkoutCtx.data.testBalanceCents
        : checkoutCtx.data.balanceCents
      : null;
  const walletEnabled = isQaPlan || Boolean(checkoutCtx.data?.walletEnabled);
  const pixEnabled = !isQaPlan && Boolean(checkoutCtx.data?.pixEnabled);
  const [coupon, setCoupon] = useState<{ code: string; discountCents: number } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [method, setMethod] = useState<PayMethod>("wallet");
  const subtotal = quote.ok ? quote.totalCents : 0;
  // Cupom aplicado vale para o subtotal em que foi validado; mudou a configuração, revalida.
  const [couponBase, setCouponBase] = useState(0);
  useEffect(() => {
    if (coupon && couponBase !== subtotal) {
      setCoupon(null);
      setCouponError(subtotal ? "Configuração alterada: aplique o cupom novamente." : "");
    }
  }, [subtotal, coupon, couponBase]);
  const total = subtotal - (coupon?.discountCents ?? 0);
  const couponM = useMutation({
    mutationFn: (code: string) => checkCoupon({ data: { code, subtotalCents: subtotal } }),
    onSuccess: (r) => {
      if (r.ok) {
        setCoupon({ code: r.code, discountCents: r.discountCents });
        setCouponBase(subtotal);
        setCouponError("");
        toast.success("Cupom aplicado.");
      } else {
        setCouponError(r.reason);
      }
    },
    onError: (e: Error) => setCouponError(e.message),
  });

  const pay = useMutation({
    mutationFn: async () => {
      if (!quote.ok) throw new Error(quote.reason);
      const { step: _s, ...sel } = w;
      if (!plan || plan.unavailable_reason)
        throw new Error(plan?.unavailable_reason ?? "Escolha um plano.");
      const res = await create({
        data: {
          ...applicablePayload(plan.product_kind, sel),
          planCode: sel.planCode,
          purpose: sel.purpose,
          idempotencyKey: idem,
          acceptedPrice: total,
          ...(coupon ? { couponCode: coupon.code } : {}),
        },
      });
      trackEvent("order_created", { entityType: "proxy", entityId: res.id });
      const paid = await payWallet({ data: { id: res.id } });
      return { ...res, delivery: paid.delivery };
    },
    onSuccess: (res) => {
      sessionStorage.removeItem(storageKey);
      void checkoutCtx.refetch();
      setCompleted({ id: res.id, number: res.number, delivery: res.delivery });
    },
    onError: (e: Error) => {
      if (handleIdentityRequired(e)) return;
      toast.error(e.message);
      void checkoutCtx.refetch();
    },
  });

  const pixPay = useMutation({
    mutationFn: async () => {
      if (!quote.ok) throw new Error(quote.reason);
      const { step: _s, ...sel } = w;
      if (!plan || plan.unavailable_reason)
        throw new Error(plan?.unavailable_reason ?? "Escolha um plano.");
      const res = await create({
        data: {
          ...applicablePayload(plan.product_kind, sel),
          planCode: sel.planCode,
          purpose: sel.purpose,
          idempotencyKey: idem,
          acceptedPrice: total,
          ...(coupon ? { couponCode: coupon.code } : {}),
        },
      });
      trackEvent("order_created", { entityType: "proxy", entityId: res.id });
      const cob = await payPix({ data: { id: res.id } });
      return { id: res.id, number: res.number, ...cob };
    },
    onSuccess: (c) => {
      setPixExpired(false);
      setPixCharge(c);
    },
    onError: (e: Error) => {
      if (handleIdentityRequired(e)) return;
      toast.error(e.message);
    },
  });
  // Consulta o banco a cada 4 s enquanto o PIX está aberto.
  useEffect(() => {
    if (!pixCharge || pixExpired || completed) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await pixStatus({ data: { id: pixCharge.id } });
        if (stop) return;
        if (r.paid) {
          sessionStorage.removeItem(storageKey);
          setCompleted({
            id: pixCharge.id,
            number: pixCharge.number,
            delivery: r.status === "active" ? "delivered" : "queued",
          });
          setPixCharge(null);
        } else if (r.cancelled) setPixExpired(true);
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    };
    const t = setInterval(() => void tick(), 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [pixCharge, pixExpired, completed, pixStatus, storageKey]);

  void activeKind;
  void kind;
  void ProductDecisionPanel;
  void HowItWorks;
  void ConfigStep;
  void confirmed;
  void restoreNotice;
  const purposeLabel2 = purposeLabel ?? "—";
  const sumRows: Array<[string, string]> = [];
  if (quote.ok) {
    const c = quote.config;
    if (c["location"] ?? c["country"])
      sumRows.push(["Localização", String(c["location"] ?? c["country"])]);
    if (c["protocol"]) sumRows.push(["Protocolo", String(c["protocol"])]);
  }
  if (w.step >= 1) sumRows.push(["Uso", purposeLabel2]);
  if (quote.ok && w.step >= 2) {
    if (quote.config["traffic_gb"]) sumRows.push(["Pacote", `${quote.config["traffic_gb"]} GB`]);
    else sumRows.push(["Quantidade", String(quote.units)]);
    if (plan?.product_kind === "datacenter" && plan.device_options.length > 0)
      sumRows.push(["Dispositivos", String(w.devices)]);
    if (quote.config["period"]) sumRows.push(["Período", String(quote.config["period"])]);
  }
  const insufficient = method === "wallet" && balance != null && quote.ok && balance < total;
  const go = (step: number) => {
    setW((c) => ({ ...c, step }));
    window.scrollTo({
      top: document.getElementById("pxc-top")?.offsetTop ?? 0,
      behavior: "smooth",
    });
  };
  const warning =
    w.step >= 2 &&
    user &&
    quote.ok &&
    (!walletEnabled && method === "wallet" ? (
      <p className="pxc-alert">
        Pagamento com saldo em liberação. Fale com o atendimento para concluir esta compra.
      </p>
    ) : insufficient ? (
      <p className={`pxc-alert ${w.step === 3 ? "is-strong" : ""}`}>
        Saldo insuficiente.{" "}
        {w.step === 3
          ? "Adicione saldo para concluir esta compra."
          : "Você poderá adicionar saldo na última etapa."}
      </p>
    ) : null);
  const cta =
    w.step === 3 && quote.ok && !completed ? (
      !user ? (
        <Button asChild className="pxc-cta w-full">
          <Link
            to="/login"
            onClick={() => sessionStorage.setItem("franco-login-destination", "/proxy")}
          >
            Entrar para finalizar
          </Link>
        </Button>
      ) : method === "pix" && pixEnabled ? (
        pixCharge ? null : (
          <button
            type="button"
            className="pxc-cta w-full"
            disabled={pixPay.isPending || !idem}
            onClick={() => pixPay.mutate()}
          >
            <Check className="size-4" />
            {pixPay.isPending ? "Gerando PIX..." : `Pagar ${brl(total)} com PIX`}
          </button>
        )
      ) : method === "pix" || insufficient ? (
        <Button asChild className="pxc-cta w-full">
          <Link to="/dashboard/carteira">Adicionar saldo via PIX</Link>
        </Button>
      ) : (
        <button
          type="button"
          className="pxc-cta w-full"
          disabled={pay.isPending || !walletEnabled || !idem || balance == null}
          onClick={() => pay.mutate()}
        >
          <Check className="size-4" />
          {pay.isPending ? "Processando..." : `Confirmar compra por ${brl(total)}`}
        </button>
      )
    ) : null;

  return (
    <ProxyPanelShell>
      <ProxyBanner />
      <ProxyHowItWorks />
      <div id="pxc-top" />
      <ProxyStepper step={w.step} />

      {catalog.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : catalog.isError ? (
        <div className="pxb-step-wrap text-center">
          <AlertTriangle className="mx-auto size-8 text-warning" />
          <p className="mt-3 font-semibold">Não foi possível carregar os planos.</p>
          <Button className="mt-4" variant="outline" onClick={() => void catalog.refetch()}>
            <RefreshCw /> Tentar de novo
          </Button>
        </div>
      ) : w.step === 0 ? (
        <ProxyProductStep
          plans={plans}
          onContract={(p) => {
            pickPlan(p);
            setRestoreNotice("");
            go(1);
          }}
        />
      ) : !plan ? null : (
        <div className="pxc-layout">
          <section className="min-w-0">
            {completed ? (
              <div className="pxc-card pxc-done" role="status">
                <span className="pxc-done-ic">
                  <Check />
                </span>
                <h2 className="pxc-h2">
                  Compra confirmada · PX-{String(completed.number).padStart(6, "0")}
                </h2>
                <p className="pxc-sub">
                  {completed.delivery === "delivered"
                    ? "Sua proxy foi ativada. As credenciais já estão no seu painel."
                    : "Pagamento recebido. Estamos preparando sua proxy e avisaremos assim que estiver pronta."}
                </p>
                <Button asChild className="pxc-cta mt-4">
                  <Link to="/dashboard/proxy/$id" params={{ id: completed.id }}>
                    Ver minha proxy
                  </Link>
                </Button>
              </div>
            ) : (
              <>
                {w.step === 1 && (
                  <PurposeStep
                    plan={plan}
                    purposes={purposes}
                    value={w.purpose}
                    onChange={(purpose) => setW({ ...w, purpose })}
                  />
                )}
                {w.step === 2 && (
                  <QuantityStep
                    plan={plan}
                    sel={w}
                    set={(patch) => setW((c) => ({ ...c, ...patch }))}
                  />
                )}
                {w.step === 3 &&
                  quote.ok &&
                  (pixCharge ? (
                    <ProxyPixPanel
                      number={pixCharge.number}
                      copyPaste={pixCharge.copyPaste}
                      amountCents={pixCharge.amountCents}
                      expiresAt={pixCharge.expiresAt}
                      expired={pixExpired}
                      onCancel={() => {
                        setPixCharge(null);
                        setPixExpired(false);
                        setIdem(crypto.randomUUID());
                      }}
                    />
                  ) : (
                    <PayStep
                      plan={plan}
                      quote={quote}
                      total={total}
                      balance={balance ?? 0}
                      method={method}
                      setMethod={setMethod}
                      walletEnabled={walletEnabled}
                      pixEnabled={pixEnabled}
                    />
                  ))}
                {w.step === 3 && !quote.ok && (
                  <div className="pxc-card">
                    <p className="pxc-sub">{quote.reason}</p>
                  </div>
                )}
                <StepNav
                  step={w.step}
                  canNext={canNext}
                  onBack={() => go(w.step - 1)}
                  onNext={() => go(w.step + 1)}
                />
              </>
            )}
          </section>
          <CheckoutSummary
            plan={plan}
            rows={sumRows}
            quote={quote}
            coupon={coupon}
            couponBusy={couponM.isPending}
            couponError={couponError}
            onCoupon={(c) => {
              if (!user) {
                setCouponError("Entre na sua conta para usar cupom.");
                return;
              }
              couponM.mutate(c);
            }}
            onClearCoupon={() => {
              setCoupon(null);
              setCouponError("");
            }}
            balance={balance}
            step={w.step}
            cta={cta}
            warning={warning}
          />
        </div>
      )}
    </ProxyPanelShell>
  );
}

function HowItWorks() {
  const stops = [
    { n: "01", title: "Escolha o produto", copy: "Compare a família e as opções.", Icon: Server },
    {
      n: "02",
      title: "Confirme os detalhes",
      copy: "Revise finalidade e configuração.",
      Icon: Zap,
    },
    {
      n: "03",
      title: "Acompanhe pela conta",
      copy: "Veja o andamento em um só lugar.",
      Icon: Plug,
    },
  ];
  return (
    <section className="proxy-how mt-8" aria-labelledby="como-funciona">
      <p className="text-center text-[10px] font-bold uppercase text-success">// Como funciona</p>
      <h2
        id="como-funciona"
        className="mt-2 text-center font-display text-xl font-bold sm:text-2xl"
      >
        Da escolha ao acompanhamento em poucos passos
      </h2>
      <div className="proxy-journey mt-4">
        <span className="proxy-journey-track" aria-hidden="true">
          <span className="proxy-journey-light" />
        </span>
        {stops.map(({ n, title, copy, Icon }) => (
          <div className="proxy-journey-stop" key={n}>
            <div className="proxy-journey-icon">
              <Icon className="size-5" />
              <span>{n}</span>
            </div>
            <div className="min-w-0 pt-1">
              <h3 className="font-display text-sm font-bold">{title}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{copy}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const LIST_ORDER: ProductKind[] = ["datacenter", "isp", "residential", "mobile"];
function ProductDecisionPanel({
  kinds,
  plans,
  activeKind,
  plan,
  w,
  setW,
  pickKind,
  pickPlan,
  quote,
  onContinue,
}: {
  kinds: ProductKind[];
  plans: KindPlan[];
  activeKind: ProductKind | null;
  plan: KindPlan | undefined;
  w: Wizard;
  setW: (w: Wizard) => void;
  pickKind: (kind: ProductKind) => void;
  pickPlan: (plan: KindPlan) => void;
  quote: ReturnType<typeof quoteKind>;
  onContinue: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(".proxy-is-selected");
    if (!list || !el || list.scrollWidth <= list.clientWidth) return;
    const left = el.offsetLeft - list.offsetLeft - (list.clientWidth - el.offsetWidth) / 2;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ left: Math.max(0, left), behavior: reduce ? "auto" : "smooth" });
  }, [plan?.code]);
  if (!activeKind) return null;
  const I = KIND_ICON[activeKind];
  return (
    <div className="proxy-buy-grid">
      <div ref={listRef} role="tablist" aria-label="Produtos Proxy" className="proxy-product-list">
        {[...plans]
          .sort((a, b) => LIST_ORDER.indexOf(a.product_kind) - LIST_ORDER.indexOf(b.product_kind))
          .map((product) => {
            const k = product.product_kind;
            const KIcon = KIND_ICON[k];
            const fp = !product.unavailable_reason ? fromPrice(product) : null;
            const on = product.code === plan?.code;
            return (
              <Button
                key={product.code}
                role="tab"
                type="button"
                variant="outline"
                aria-selected={on}
                onClick={() => pickPlan(product)}
                className={`proxy-kind-${k} proxy-product-choice ${on ? "proxy-is-selected" : ""}`}
              >
                <span className="proxy-product-icon">
                  <KIcon />
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="block text-[10px] font-bold uppercase text-[color:var(--proxy-family)]">
                    {PRODUCT_KIND_LABEL[k]}
                  </span>
                  <strong className="mt-0.5 block font-display text-base">
                    {product.public_name}
                  </strong>
                  <span className="mt-0.5 block truncate text-[11px] font-normal text-muted-foreground">
                    {product.short_description || PRODUCT_KIND_HINT[k]}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {fp ? (
                    <>
                      <span className="block text-[9px] font-normal text-muted-foreground">
                        a partir de
                      </span>
                      <strong className="block font-display text-base">{brl(fp.cents)}</strong>
                      <span className="block max-w-24 text-[9px] font-normal text-muted-foreground">
                        {fp.unit}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">Indisponível</span>
                  )}
                </span>
                <span className="proxy-product-mark">{on ? <Check /> : <ChevronRight />}</span>
              </Button>
            );
          })}
      </div>

      <section
        role="tabpanel"
        key={plan?.code ?? activeKind}
        className={`proxy-detail proxy-panel-swap proxy-kind-${activeKind}`}
      >
        {!plan ? (
          <p className="p-6 text-sm text-muted-foreground">
            Nenhum plano desta família está disponível.
          </p>
        ) : (
          <>
            <header className="proxy-detail-header">
              <div className="proxy-detail-icon">
                <I />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="proxy-family-badge">
                    {PRODUCT_KIND_LABEL[activeKind]}
                  </Badge>
                  {plan.is_qa && <Badge variant="outline">QA</Badge>}
                </div>
                <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
                  {plan.public_name}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{plan.short_description}</p>
              </div>
            </header>
            {plan.description && <p className="proxy-detail-description">{plan.description}</p>}
            <div className="proxy-facts">
              {factEntries(plan).map(({ label, value, Icon }) => (
                <div key={label}>
                  <Icon />
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <SupplierHighlights plan={plan} />
            {plan.product_kind === "residential" && (
              <ResidentialCoverage coverage={plan.options.supplier_info.coverage} />
            )}
            <InlineConfiguration plan={plan} w={w} setW={setW} />
            <footer className="proxy-checkout-bar">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">
                  {quote.ok ? "Total da configuração" : "A partir de"}
                </span>
                <p className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  {quote.ok ? (
                    <>
                      <strong className="font-display text-3xl">{brl(quote.totalCents)}</strong>
                      <span className="text-xs text-muted-foreground">
                        / {quote.cycleDays} dias
                      </span>
                    </>
                  ) : fromPrice(plan) ? (
                    <>
                      <strong className="font-display text-3xl">
                        {brl(fromPrice(plan)?.cents ?? 0)}
                      </strong>
                      <span className="text-xs text-muted-foreground">{fromPrice(plan)?.unit}</span>
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground">Preço a definir</span>
                  )}
                </p>
                {!quote.ok && <p className="mt-1 text-xs text-warning">{quote.reason}</p>}
              </div>
              <Button
                size="lg"
                className="proxy-main-cta min-w-40"
                disabled={!quote.ok || Boolean(plan.unavailable_reason)}
                onClick={onContinue}
              >
                Continuar <ChevronRight />
              </Button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}

function factEntries(plan: KindPlan) {
  const facts: Array<{ label: string; value: string; Icon: typeof Server }> = [];
  const countries = plan.options.countries.length || plan.locations.length;
  const protocols = [
    ...new Set(plan.protocol_options.map((x) => x.protocol).concat(plan.protocols)),
  ];
  if (countries)
    facts.push({
      label: "Localizações",
      value: `${countries} ${countries === 1 ? "opção" : "opções"}`,
      Icon: Globe2,
    });
  if (protocols.length)
    facts.push({ label: "Protocolos", value: protocols.join(" / "), Icon: Network });
  if (plan.product_kind === "residential") {
    const t = plan.options.traffic;
    if (t.length)
      facts.push({
        label: "Pacotes",
        value: `${t[0]!.gb}–${t[t.length - 1]!.gb} GB`,
        Icon: ShieldCheck,
      });
  } else if (plan.max_quantity)
    facts.push({
      label: "Quantidade",
      value: `${plan.min_quantity}–${plan.max_quantity}`,
      Icon: ShieldCheck,
    });
  return facts.slice(0, 3);
}

function InlineConfiguration({
  plan,
  w,
  setW,
}: {
  plan: KindPlan;
  w: Wizard;
  setW: (w: Wizard) => void;
}) {
  const o = plan.options;
  const protocols = (
    plan.protocol_options.length
      ? plan.protocol_options
      : plan.protocols.map((protocol) => ({ protocol, price_delta_cents: 0 }))
  ).map((x) => ({
    value: x.protocol,
    label: x.protocol,
    extra: x.price_delta_cents ? `+${brl(x.price_delta_cents)}` : undefined,
  }));
  return (
    <div className="proxy-inline-config">
      {plan.product_kind === "datacenter" && (
        <>
          {plan.locations.length > 0 && (
            <CountryChooser
              label="Localização"
              options={plan.locations.map((label) => ({ value: label, label }))}
              value={w.location}
              onChange={(location) => setW({ ...w, location })}
            />
          )}
          {protocols.length > 0 && (
            <Chooser
              label="Protocolo"
              options={protocols}
              value={w.protocol}
              onChange={(protocol) => setW({ ...w, protocol })}
            />
          )}
          {plan.device_options.length > 1 && (
            <Chooser
              label="Dispositivos simultâneos"
              options={plan.device_options.map((d) => ({
                value: String(d.devices),
                label: `${d.devices} dispositivos`,
                extra: d.price_delta_cents ? `+${brl(d.price_delta_cents)}` : "Incluso",
              }))}
              value={String(w.devices)}
              onChange={(v) => setW({ ...w, devices: Number(v) })}
            />
          )}
          {plan.options.bandwidth.length > 0 && (
            <Chooser
              label="Limite de banda"
              options={o.bandwidth.map((b) => ({
                value: String(b.mbps),
                label: `${b.mbps} Mbps`,
                extra: b.price_delta_cents ? `+${brl(b.price_delta_cents)}` : "Padrão",
              }))}
              value={String(w.bandwidthMbps ?? "")}
              onChange={(v) => setW({ ...w, bandwidthMbps: Number(v) })}
            />
          )}
          <QuantityControl plan={plan} w={w} setW={setW} />
        </>
      )}
      {plan.product_kind === "residential" && (
        <>
          {o.countries.length > 0 && (
            <CountryChooser
              label="Cobertura / país"
              options={o.countries.map((c) => ({ value: c.id, label: c.label }))}
              value={w.countryId ?? ""}
              onChange={(countryId) => setW({ ...w, countryId })}
            />
          )}
          {protocols.length > 0 && (
            <Chooser
              label="Protocolo"
              options={protocols}
              value={w.protocol}
              onChange={(protocol) => setW({ ...w, protocol })}
            />
          )}
          {o.rotations.length > 0 && (
            <Chooser
              label="Tipo de sessão"
              options={o.rotations.map((x) => ({ value: x.id, label: x.label }))}
              value={w.rotationId ?? ""}
              onChange={(rotationId) => setW({ ...w, rotationId })}
            />
          )}
          {o.traffic.length > 0 && (
            <Chooser
              label="Pacote de tráfego"
              options={o.traffic.map((t) => ({
                value: String(t.gb),
                label: `${t.gb} GB`,
                extra: brl(t.price_cents),
              }))}
              value={String(w.trafficGb ?? "")}
              onChange={(v) => setW({ ...w, trafficGb: Number(v) })}
            />
          )}
        </>
      )}
      {(plan.product_kind === "isp" || plan.product_kind === "mobile") && (
        <>
          {o.countries.length > 0 && (
            <CountryChooser
              label="Localização"
              options={o.countries.map((c) => ({ value: c.id, label: c.label }))}
              value={w.countryId ?? ""}
              onChange={(countryId) =>
                setW({
                  ...w,
                  countryId,
                  operatorId:
                    o.operators.find((x) => !x.country_id || x.country_id === countryId)?.id ??
                    null,
                })
              }
            />
          )}
          {protocols.length > 0 && (
            <Chooser
              label="Protocolo"
              options={protocols}
              value={w.protocol}
              onChange={(protocol) => setW({ ...w, protocol })}
            />
          )}
          {o.periods.length > 0 && (
            <Chooser
              label="Período"
              options={o.periods.map((p) => ({
                value: p.id,
                label: p.label,
                extra: brl(p.price_cents),
              }))}
              value={w.periodId ?? ""}
              onChange={(periodId) => setW({ ...w, periodId })}
            />
          )}
          {o.operators.filter((x) => !x.country_id || x.country_id === w.countryId).length > 0 && (
            <Chooser
              label="Operadora"
              options={o.operators
                .filter((x) => !x.country_id || x.country_id === w.countryId)
                .map((x) => ({ value: x.id, label: x.label }))}
              value={w.operatorId ?? ""}
              onChange={(operatorId) => setW({ ...w, operatorId })}
            />
          )}
          {o.rotations.length > 0 && (
            <Chooser
              label="Rotação"
              options={o.rotations.map((x) => ({ value: x.id, label: x.label }))}
              value={w.rotationId ?? ""}
              onChange={(rotationId) => setW({ ...w, rotationId })}
            />
          )}
          {o.target_sections.length > 0 && (
            <Chooser
              label="Seção de destino"
              options={o.target_sections.map((x) => ({ value: x.id, label: x.label }))}
              value={w.targetSectionId ?? ""}
              onChange={(targetSectionId) => setW({ ...w, targetSectionId })}
            />
          )}
          <QuantityControl plan={plan} w={w} setW={setW} />
        </>
      )}
    </div>
  );
}

function QuantityControl({
  plan,
  w,
  setW,
}: {
  plan: KindPlan;
  w: Wizard;
  setW: (w: Wizard) => void;
}) {
  return (
    <fieldset>
      <legend className="proxy-field-label">Quantidade</legend>
      <div className="mt-2 flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Diminuir"
          onClick={() => setW({ ...w, quantity: clampProxyQuantity(plan, w.quantity - 1) })}
          disabled={w.quantity <= plan.min_quantity}
        >
          <Minus />
        </Button>
        <Input
          aria-label="Quantidade"
          type="number"
          min={plan.min_quantity}
          max={plan.max_quantity}
          value={w.quantity}
          onChange={(e) =>
            setW({ ...w, quantity: clampProxyQuantity(plan, Number(e.target.value)) })
          }
          className="h-10 w-24 text-center"
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Aumentar"
          onClick={() => setW({ ...w, quantity: clampProxyQuantity(plan, w.quantity + 1) })}
          disabled={w.quantity >= plan.max_quantity}
        >
          <Plus />
        </Button>
      </div>
    </fieldset>
  );
}

const COUNTRY_CODE: Record<string, string> = {
  brasil: "BR",
  brazil: "BR",
  "estados unidos": "US",
  "united states": "US",
  inglaterra: "GB",
  "reino unido": "GB",
  "united kingdom": "GB",
  portugal: "PT",
  áustria: "AT",
  canadá: "CA",
  "república tcheca": "CZ",
  frança: "FR",
  alemanha: "DE",
  "hong kong": "HK",
  índia: "IN",
  israel: "IL",
  itália: "IT",
  japão: "JP",
  "coreia do sul": "KR",
  letônia: "LV",
  holanda: "NL",
  polônia: "PL",
  romênia: "RO",
  singapura: "SG",
  espanha: "ES",
  taiwan: "TW",
  tailândia: "TH",
  turquia: "TR",
  ucrânia: "UA",
};
function isoOf(name: string, code?: string) {
  const byName =
    COUNTRY_CODE[
      name
        .toLocaleLowerCase("pt-BR")
        .replace(/\s*\(teste\)/, "")
        .trim()
    ];
  return byName ?? (code && /^[A-Za-z]{2}$/.test(code) ? code.toUpperCase() : null);
}
function Flag({ name, code }: { name: string; code?: string }) {
  const iso = isoOf(name, code);
  if (!iso) return <MapPin />;
  return (
    <img
      src={`https://flagcdn.com/w40/${iso.toLowerCase()}.png`}
      alt=""
      aria-hidden="true"
      width={24}
      height={16}
      loading="lazy"
      className="proxy-flag"
    />
  );
}
function SupplierHighlights({ plan }: { plan: KindPlan }) {
  const info = plan.options.supplier_info;
  if (!info.features.length && !info.specs.length && info.free_rotations == null) return null;
  return (
    <div className="proxy-highlights">
      {info.specs.length > 0 && (
        <dl className="proxy-specs">
          {info.specs.map((s) => (
            <div key={s.id}>
              <dt>{s.id}</dt>
              <dd>{s.label}</dd>
            </div>
          ))}
        </dl>
      )}
      {info.features.length > 0 && (
        <ul>
          {info.features.map((f) => (
            <li key={f}>
              <Check />
              {f}
            </li>
          ))}
        </ul>
      )}
      {info.free_rotations != null && info.free_rotations > 0 && (
        <p className="text-xs text-muted-foreground">
          <RefreshCw className="mr-1 inline size-3" />
          {info.free_rotations} troca de IP grátis por proxy incluída
        </p>
      )}
    </div>
  );
}

function ResidentialCoverage({ coverage }: { coverage: string | null }) {
  const fetchCoverage = useServerFn(getResidentialCoverage);
  const fetchCountry = useServerFn(getResidentialCountry);
  const q = useQuery({
    queryKey: ["proxy", "residential-geo"],
    queryFn: () => fetchCoverage(),
    staleTime: 3_600_000,
  });
  const [search, setSearch] = useState("");
  const [sel, setSel] = useState("br");
  const countries = q.data?.countries ?? [];
  const detail = useQuery({
    queryKey: ["proxy", "residential-geo", sel],
    queryFn: () => fetchCountry({ data: { code: sel } }),
    enabled: Boolean(sel) && countries.length > 0,
    staleTime: 3_600_000,
  });
  const term = search.toLocaleLowerCase("pt-BR");
  const shown = countries.filter(
    (c) => c.name.toLocaleLowerCase("pt-BR").includes(term) || c.code === term,
  );
  const cur = countries.find((c) => c.code === sel);
  return (
    <div className="proxy-coverage">
      <p className="proxy-field-label flex items-center gap-2 text-[color:var(--proxy-family)]">
        <Globe2 className="size-4" /> Cobertura global
      </p>
      <div className="proxy-coverage-inner">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          {coverage && (
            <p>
              <strong className="font-display text-3xl text-[color:var(--proxy-family)]">
                {coverage}
              </strong>{" "}
              <span className="text-sm text-muted-foreground">países com IP residencial</span>
            </p>
          )}
          {countries.length > 0 && (
            <p className="text-sm text-muted-foreground">
              <strong className="text-foreground">{countries.length}</strong> localizações no mapa
              de segmentação
            </p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {countries.slice(0, 12).map((c) => (
            <img
              key={c.code}
              src={`https://flagcdn.com/w40/${c.code}.png`}
              alt={c.name}
              title={c.name}
              width={28}
              height={19}
              loading="lazy"
              className="proxy-flag"
            />
          ))}
          {countries.length > 12 && (
            <span className="ml-1 text-sm font-semibold text-[color:var(--proxy-family)]">
              +{countries.length - 12} países
            </span>
          )}
        </div>
      </div>
      <div className="proxy-geo">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Buscar país"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Buscar entre ${countries.length || "todos os"} países...`}
            className="pl-9"
          />
        </div>
        {q.isLoading ? (
          <Skeleton className="mt-2 h-40" />
        ) : q.data && !q.data.ok ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Lista de países indisponível no momento. Tente novamente em instantes.
          </p>
        ) : (
          <div role="listbox" aria-label="Países disponíveis" className="proxy-geo-list">
            {shown.map((c) => (
              <button
                key={c.code}
                type="button"
                role="option"
                aria-selected={sel === c.code}
                onClick={() => setSel(c.code)}
                className={`proxy-geo-item ${sel === c.code ? "proxy-is-selected" : ""}`}
              >
                <img
                  src={`https://flagcdn.com/w40/${c.code}.png`}
                  alt=""
                  width={22}
                  height={15}
                  loading="lazy"
                  className="proxy-flag"
                />
                <span className="truncate">{c.name}</span>
                {sel === c.code && <Check className="ml-auto size-4" />}
              </button>
            ))}
            {shown.length === 0 && (
              <p className="p-3 text-sm text-muted-foreground">Nenhum país encontrado.</p>
            )}
          </div>
        )}
        {cur && (
          <div className="proxy-geo-detail">
            <p className="flex items-center gap-2 font-semibold">
              <img
                src={`https://flagcdn.com/w40/${cur.code}.png`}
                alt=""
                width={24}
                height={16}
                className="proxy-flag"
              />
              {cur.name}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {cur.states} regiões · {cur.cities} cidades · {cur.asns} provedores (ISP)
            </p>
            {detail.data?.ok && detail.data.states.length > 0 && (
              <p className="mt-2 line-clamp-3 text-xs text-muted-foreground">
                Cidades:{" "}
                {detail.data.states
                  .flatMap((s) => s.cities)
                  .slice(0, 24)
                  .join(", ")}
                {cur.cities > 24 ? "…" : ""}
              </p>
            )}
            <p className="mt-2 text-xs">
              País, cidade e provedor são escolhidos na sua conta ao gerar a conexão — o pacote de
              GB vale para todos.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function CountryChooser({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const shown = options.filter((o) =>
    o.label.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")),
  );
  const compact = options.length <= 40;
  return (
    <fieldset>
      <legend className="proxy-field-label">{label}</legend>
      {compact ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {options.map((o) => (
            <Button
              key={o.value}
              variant="outline"
              type="button"
              aria-pressed={value === o.value}
              onClick={() => onChange(o.value)}
              className={`proxy-option ${value === o.value ? "proxy-is-selected" : ""}`}
            >
              <Flag name={o.label} code={o.value} />
              {o.label}
              {value === o.value && <Check />}
            </Button>
          ))}
        </div>
      ) : (
        <div className="mt-2">
          <Button
            variant="outline"
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="h-11 w-full justify-between sm:max-w-sm"
          >
            <span className="truncate">
              {options.find((o) => o.value === value)?.label ?? "Selecionar país"}
            </span>
            <ChevronRight className={open ? "rotate-90" : ""} />
          </Button>
          {open && (
            <div className="proxy-country-menu">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar país..."
                  className="pl-9"
                />
              </div>
              <div role="listbox" className="mt-2 max-h-56 overflow-y-auto">
                {shown.map((o) => (
                  <Button
                    key={o.value}
                    variant="ghost"
                    type="button"
                    role="option"
                    aria-selected={value === o.value}
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                      setSearch("");
                    }}
                    className="w-full justify-between"
                  >
                    <span className="truncate">{o.label}</span>
                    {value === o.value && <Check />}
                  </Button>
                ))}
                {shown.length === 0 && (
                  <p className="p-3 text-sm text-muted-foreground">Nenhum país encontrado.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

const LABELS: Record<string, string> = {
  location: "Localização",
  protocol: "Protocolo",
  devices: "Dispositivos",
  quantity: "Quantidade",
  bandwidth_limit_mbps: "Banda (Mbps)",
  traffic_gb: "Tráfego (GB)",
  country: "País",
  period: "Período",
  operator: "Operadora",
  rotation: "Rotação",
  target_section: "Seção",
};
const labelOf = (k: string) => LABELS[k] ?? k;
const isTech = (k: string) => k.endsWith("_id") || k.endsWith("_code");
const MAIN_KEYS = ["location", "country", "protocol", "quantity"];

function ConfigStep({ plan, w, setW }: { plan: KindPlan; w: Wizard; setW: (w: Wizard) => void }) {
  const o = plan.options;
  const qty = (
    <div>
      <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        Quantidade
      </p>
      <div className="mt-2 flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Diminuir"
          onClick={() => setW({ ...w, quantity: clampProxyQuantity(plan, w.quantity - 1) })}
          disabled={w.quantity <= plan.min_quantity}
        >
          <Minus />
        </Button>
        <Input
          aria-label="Quantidade"
          type="number"
          inputMode="numeric"
          min={plan.min_quantity}
          max={plan.max_quantity}
          value={w.quantity}
          onChange={(e) =>
            setW({ ...w, quantity: clampProxyQuantity(plan, Number(e.target.value)) })
          }
          className="h-10 w-24 text-center"
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Aumentar"
          onClick={() => setW({ ...w, quantity: clampProxyQuantity(plan, w.quantity + 1) })}
          disabled={w.quantity >= plan.max_quantity}
        >
          <Plus />
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        De {plan.min_quantity} a {plan.max_quantity} por pedido. Precisa de mais?{" "}
        <Link to="/dashboard/suporte" className="text-brand-light hover:underline">
          Fale com o atendimento
        </Link>
        .
      </p>
    </div>
  );
  return (
    <div
      className={`proxy-config proxy-kind-${plan.product_kind} space-y-5 rounded-md border border-border bg-surface p-4 sm:p-5`}
    >
      <div className="flex items-center gap-4">
        <span className="proxy-kind-symbol" aria-hidden="true">
          {KIND_EMOJI[plan.product_kind]}
        </span>
        <div>
          <p className="text-xs font-semibold uppercase text-muted-foreground">03 / Configuração</p>
          <h2 className="font-display text-2xl font-bold">
            Configure seu {PRODUCT_KIND_LABEL[plan.product_kind].toLowerCase()}
          </h2>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Apenas opções disponibilizadas por este plano aparecem aqui. O total é atualizado no resumo.
      </p>
      {plan.product_kind === "datacenter" && (
        <>
          {plan.locations.length > 0 && (
            <Chooser
              label="Localização"
              options={plan.locations.map((l) => ({ value: l, label: l }))}
              value={w.location}
              onChange={(location) => setW({ ...w, location })}
            />
          )}
          <Chooser
            label="Protocolo"
            options={(plan.protocol_options.length
              ? plan.protocol_options
              : plan.protocols.map((protocol) => ({ protocol, price_delta_cents: 0 }))
            ).map((x) => ({
              value: x.protocol,
              label: x.protocol,
              extra: x.price_delta_cents ? `+${brl(x.price_delta_cents)}` : undefined,
            }))}
            value={w.protocol}
            onChange={(protocol) => setW({ ...w, protocol })}
          />
          {qty}
          {plan.device_options.length > 1 && (
            <Chooser
              label="Dispositivos por proxy"
              options={plan.device_options.map((d) => ({
                value: String(d.devices),
                label: `${d.devices}`,
                extra: d.price_delta_cents ? `+${brl(d.price_delta_cents)}` : "Padrão",
              }))}
              value={String(w.devices)}
              onChange={(v) => setW({ ...w, devices: Number(v) })}
            />
          )}
          {o.bandwidth.length > 0 && (
            <Chooser
              label="Limite de banda"
              options={o.bandwidth.map((b) => ({
                value: String(b.mbps),
                label: `${b.mbps} Mbps`,
                extra: b.price_delta_cents ? `+${brl(b.price_delta_cents)}` : "Padrão",
              }))}
              value={String(w.bandwidthMbps ?? "")}
              onChange={(v) => setW({ ...w, bandwidthMbps: Number(v) })}
            />
          )}
        </>
      )}
      {plan.product_kind === "residential" && (
        <>
          {o.traffic.length ? (
            <Chooser
              label="Pacote de tráfego"
              options={o.traffic.map((t) => ({
                value: String(t.gb),
                label: `${t.gb} GB`,
                extra: brl(t.price_cents),
              }))}
              value={String(w.trafficGb ?? "")}
              onChange={(v) => setW({ ...w, trafficGb: Number(v) })}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Pacotes de tráfego ainda não disponíveis.
            </p>
          )}
          {o.countries.length > 0 && (
            <Chooser
              label="País"
              options={o.countries.map((c) => ({ value: c.id, label: c.label }))}
              value={w.countryId ?? ""}
              onChange={(countryId) => setW({ ...w, countryId })}
            />
          )}
        </>
      )}
      {(plan.product_kind === "isp" || plan.product_kind === "mobile") && (
        <>
          {o.countries.length > 0 && (
            <Chooser
              label="País"
              options={o.countries.map((c) => ({ value: c.id, label: c.label }))}
              value={w.countryId ?? ""}
              onChange={(countryId) =>
                setW({
                  ...w,
                  countryId,
                  operatorId:
                    o.operators.find((x) => !x.country_id || x.country_id === countryId)?.id ??
                    null,
                })
              }
            />
          )}
          {o.periods.length > 0 && (
            <Chooser
              label="Período"
              options={o.periods.map((p) => ({
                value: p.id,
                label: p.label,
                extra: `${brl(p.price_cents)} / proxy`,
              }))}
              value={w.periodId ?? ""}
              onChange={(periodId) => setW({ ...w, periodId })}
            />
          )}
          {o.operators.filter((x) => !x.country_id || x.country_id === w.countryId).length > 0 && (
            <Chooser
              label="Operadora"
              options={o.operators
                .filter((x) => !x.country_id || x.country_id === w.countryId)
                .map((x) => ({ value: x.id, label: x.label }))}
              value={w.operatorId ?? ""}
              onChange={(operatorId) => setW({ ...w, operatorId })}
            />
          )}
          {o.rotations.length > 0 && (
            <Chooser
              label="Rotação de IP"
              options={o.rotations.map((x) => ({ value: x.id, label: x.label }))}
              value={w.rotationId ?? ""}
              onChange={(rotationId) => setW({ ...w, rotationId })}
            />
          )}
          {o.target_sections.length > 0 && (
            <Chooser
              label="Seção de destino"
              options={o.target_sections.map((x) => ({ value: x.id, label: x.label }))}
              value={w.targetSectionId ?? ""}
              onChange={(targetSectionId) => setW({ ...w, targetSectionId })}
            />
          )}
          {qty}
        </>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{k}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{v}</dd>
    </div>
  );
}

function Chooser({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; label: string; extra?: string | undefined }>;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className="proxy-field-label">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <Button
            key={o.value}
            variant="outline"
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`proxy-option ${value === o.value ? "proxy-is-selected" : ""}`}
          >
            {o.label}
            {o.extra && <span className="text-xs text-muted-foreground">{o.extra}</span>}
            {value === o.value && <Check />}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
