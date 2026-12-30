import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Globe,
  Info,
  Lock,
  Megaphone,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Tag,
  Users,
  Wallet,
  Zap,
  Instagram,
  MessageCircle,
  Music2,
  Bug,
  Target,
  QrCode,
  Rocket,
} from "lucide-react";
import { brl } from "@/lib/proxy";
import { clampProxyQuantity, type KindPlan, type KindQuote } from "@/lib/proxy-pricing";

export type CheckoutSel = {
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
type Purpose = { code: string; label: string; description?: string | null };
type SetSel = (patch: Partial<CheckoutSel>) => void;

const PURPOSE_ICON: Array<[RegExp, typeof Globe]> = [
  [/facebook|meta/i, Megaphone],
  [/google/i, Search],
  [/insta/i, Instagram],
  [/tiktok/i, Music2],
  [/whats/i, MessageCircle],
  [/scrap/i, Bug],
  [/seo|serp/i, Target],
  [/marketplace/i, Store],
  [/commerce|loja/i, ShoppingBag],
];
const iconFor = (label: string) => PURPOSE_ICON.find(([r]) => r.test(label))?.[1] ?? Globe;

/* ---------------- Etapa 2 ---------------- */
export function PurposeStep({
  plan,
  purposes,
  value,
  onChange,
}: {
  plan: KindPlan;
  purposes: Purpose[];
  value: string;
  onChange: (code: string) => void;
}) {
  const allowed = plan.allowed_purposes?.length
    ? purposes.filter((p) => plan.allowed_purposes!.includes(p.code))
    : purposes;
  return (
    <div className="pxc-card">
      <h2 className="pxc-h2">Para que vai usar?</h2>
      <p className="pxc-sub">
        Isso nos ajuda a indicar a configuração certa. Você escolheu <b>{plan.public_name}</b>.
      </p>
      <p className="pxc-warn">
        <AlertTriangle />
        Escolha o uso correto: um mesmo bloco de IPs pode funcionar bem em uma plataforma e não em
        outra.
      </p>
      <div className="pxc-purposes" role="radiogroup" aria-label="Finalidade">
        {allowed.map((p) => {
          const I = iconFor(`${p.code} ${p.label}`);
          const on = value === p.code;
          const rec = plan.recommended_purpose === p.code;
          return (
            <button
              key={p.code}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(p.code)}
              className={`pxc-purpose ${on ? "is-on" : ""}`}
            >
              {rec && <i className="pxc-rec-dot" aria-label="Recomendado" />}
              <I />
              <span>{p.label}</span>
            </button>
          );
        })}
      </div>
      {plan.recommended_purpose && (
        <p className="pxc-legend">
          <i className="pxc-rec-dot" />
          Recomendado para o plano escolhido
        </p>
      )}
    </div>
  );
}

/* ---------------- Etapa 3 ---------------- */
export function QuantityStep({
  plan,
  sel,
  set,
}: {
  plan: KindPlan;
  sel: CheckoutSel;
  set: SetSel;
}) {
  const o = plan.options;
  const step = plan.quantity_step ?? 1;
  const usesQty = plan.product_kind !== "residential";
  const quick = (plan.quick_quantities ?? []).filter(
    (n) => n >= plan.min_quantity && n <= plan.max_quantity,
  );
  const q = (n: number) => set({ quantity: clampProxyQuantity(plan, n) });
  const protocols = plan.protocol_options.length
    ? plan.protocol_options
    : plan.protocols.map((protocol) => ({ protocol, price_delta_cents: 0 }));
  const ops = o.operators.filter((x) => !x.country_id || x.country_id === sel.countryId);
  return (
    <div className="pxc-card">
      <h2 className="pxc-h2">{usesQty ? "Quantos você precisa?" : "Qual pacote você precisa?"}</h2>
      <p className="pxc-sub">
        {usesQty ? (
          <>
            Esse plano aceita de <b>{plan.min_quantity}</b> a <b>{plan.max_quantity}</b> proxies por
            pedido.
          </>
        ) : (
          "Escolha o volume de tráfego do mês."
        )}
      </p>

      {usesQty && (
        <div className="pxc-box">
          <div className="pxc-qty-row">
            <span className="pxc-label">Quantidade</span>
            <div className="pxc-stepper">
              <button
                type="button"
                aria-label="Diminuir"
                disabled={sel.quantity <= plan.min_quantity}
                onClick={() => q(sel.quantity - step)}
              >
                <Minus />
              </button>
              <input
                aria-label="Quantidade"
                inputMode="numeric"
                value={sel.quantity}
                onChange={(e) => q(Number(e.target.value.replace(/\D/g, "")) || plan.min_quantity)}
              />
              <button
                type="button"
                aria-label="Aumentar"
                disabled={sel.quantity >= plan.max_quantity}
                onClick={() => q(sel.quantity + step)}
              >
                <Plus />
              </button>
            </div>
          </div>
          {quick.length > 0 && (
            <div className="pxc-quick">
              {quick.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={sel.quantity === n}
                  className={sel.quantity === n ? "is-on" : ""}
                  onClick={() => q(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {plan.product_kind === "datacenter" && plan.device_options.length > 0 && (
        <div className="pxc-box pxc-glow">
          <p className="pxc-box-title">
            <Rocket />
            Dispositivos conectados {plan.device_options.length > 1 && <em>UPGRADE</em>}
          </p>
          <p className="pxc-sub">
            Permite que vários dispositivos ou usuários compartilhem o mesmo proxy.
          </p>
          <div className="pxc-radios" role="radiogroup" aria-label="Dispositivos">
            {plan.device_options.map((d) => {
              const on = sel.devices === d.devices;
              return (
                <button
                  key={d.devices}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set({ devices: d.devices })}
                  className={`pxc-radio ${on ? "is-on" : ""}`}
                >
                  <i />
                  <span>{d.devices} dispositivos</span>
                  <b>{d.price_delta_cents ? `+${brl(d.price_delta_cents)} / proxy` : "Padrão"}</b>
                </button>
              );
            })}
          </div>
          <Link to="/dashboard/suporte" className="pxc-more">
            Mais de {plan.max_quantity}? Consulte o atendimento
          </Link>
        </div>
      )}

      <div className="pxc-box">
        <p className="pxc-box-title">
          <Zap />
          Configuração
        </p>
        {plan.product_kind === "datacenter" && plan.locations.length > 0 && (
          <Chips
            label="Localização"
            opts={plan.locations.map((l) => ({ v: l, l }))}
            value={sel.location}
            on={(location) => set({ location })}
          />
        )}
        {o.countries.length > 0 && (
          <Chips
            label={plan.product_kind === "residential" ? "País" : "Localização"}
            opts={o.countries.map((c) => ({ v: c.id, l: c.label }))}
            value={sel.countryId ?? ""}
            on={(countryId) =>
              set({
                countryId,
                operatorId:
                  o.operators.find((x) => !x.country_id || x.country_id === countryId)?.id ?? null,
              })
            }
          />
        )}
        {protocols.length > 0 && (
          <Chips
            label="Protocolo"
            opts={protocols.map((p) => ({
              v: p.protocol,
              l: p.protocol,
              x: p.price_delta_cents ? `+${brl(p.price_delta_cents)}` : undefined,
            }))}
            value={sel.protocol}
            on={(protocol) => set({ protocol })}
          />
        )}
        {o.bandwidth.length > 1 && (
          <Chips
            label="Limite de banda"
            opts={o.bandwidth.map((b) => ({
              v: String(b.mbps),
              l: `${b.mbps} Mbps`,
              x: b.price_delta_cents ? `+${brl(b.price_delta_cents)}` : undefined,
            }))}
            value={String(sel.bandwidthMbps ?? "")}
            on={(v) => set({ bandwidthMbps: Number(v) })}
          />
        )}
        {o.traffic.length > 0 && (
          <Chips
            label="Pacote de tráfego"
            opts={o.traffic.map((t) => ({
              v: String(t.gb),
              l: `${t.gb} GB`,
              x: brl(t.price_cents),
            }))}
            value={String(sel.trafficGb ?? "")}
            on={(v) => set({ trafficGb: Number(v) })}
          />
        )}
        {o.periods.length > 0 && (
          <Chips
            label="Período"
            opts={o.periods.map((p) => ({ v: p.id, l: p.label, x: brl(p.price_cents) }))}
            value={sel.periodId ?? ""}
            on={(periodId) => set({ periodId })}
          />
        )}
        {ops.length > 0 && (
          <Chips
            label="Operadora"
            opts={ops.map((x) => ({ v: x.id, l: x.label }))}
            value={sel.operatorId ?? ""}
            on={(operatorId) => set({ operatorId })}
          />
        )}
        {o.rotations.length > 0 && (
          <Chips
            label="Rotação"
            opts={o.rotations.map((x) => ({ v: x.id, l: x.label }))}
            value={sel.rotationId ?? ""}
            on={(rotationId) => set({ rotationId })}
          />
        )}
        {o.target_sections.length > 0 && (
          <Chips
            label="Seção de destino"
            opts={o.target_sections.map((x) => ({ v: x.id, l: x.label }))}
            value={sel.targetSectionId ?? ""}
            on={(targetSectionId) => set({ targetSectionId })}
          />
        )}
      </div>
    </div>
  );
}

function Chips({
  label,
  opts,
  value,
  on,
}: {
  label: string;
  opts: Array<{ v: string; l: string; x?: string | undefined }>;
  value: string;
  on: (v: string) => void;
}) {
  const [open, setOpen] = useState(opts.length <= 8);
  const shown = open ? opts : opts.slice(0, 8);
  return (
    <fieldset className="pxc-field">
      <legend className="pxc-label">{label}</legend>
      <div className="pxc-chips">
        {shown.map((o) => (
          <button
            key={o.v}
            type="button"
            aria-pressed={value === o.v}
            className={value === o.v ? "is-on" : ""}
            onClick={() => on(o.v)}
          >
            {o.l}
            {o.x && <small>{o.x}</small>}
            {value === o.v && <Check />}
          </button>
        ))}
        {!open && (
          <button type="button" onClick={() => setOpen(true)}>
            +{opts.length - 8} opções
          </button>
        )}
      </div>
    </fieldset>
  );
}

/* ---------------- Etapa 4 ---------------- */
export type PayMethod = "wallet" | "pix";
export function PayStep({
  plan,
  quote,
  total,
  balance,
  method,
  setMethod,
  walletEnabled,
  pixEnabled,
  children,
}: {
  plan: KindPlan;
  quote: Extract<KindQuote, { ok: true }>;
  total: number;
  balance: number;
  method: PayMethod;
  setMethod: (m: PayMethod) => void;
  walletEnabled: boolean;
  pixEnabled: boolean;
  children?: ReactNode;
}) {
  const [details, setDetails] = useState(false);
  const after = balance - total;
  return (
    <div className="pxc-card">
      <h2 className="pxc-h2">Finalizar compra</h2>
      <p className="pxc-sub">Escolha como pagar e confirme seu pedido.</p>
      <div className="pxc-box">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="pxc-kicker">Seu pedido</p>
            <p className="font-display text-base font-bold">{plan.public_name}</p>
            <p className="pxc-sub !mt-0">
              {quote.units} × {brl(quote.unitCents)} · {quote.cycleDays} dias
            </p>
          </div>
          <button
            type="button"
            className="pxc-link"
            aria-expanded={details}
            onClick={() => setDetails(!details)}
          >
            Ver detalhes do plano <ChevronDown className={details ? "rotate-180" : ""} />
          </button>
        </div>
        {details && (
          <ul className="pxc-details">
            {quote.lines.map((l) => (
              <li key={l.label}>
                <span>{l.label}</span>
                <b>{brl(l.cents)}</b>
              </li>
            ))}
            {plan.description && (
              <li className="!block text-muted-foreground">{plan.description}</li>
            )}
          </ul>
        )}
      </div>
      <div className="pxc-box">
        <p className="pxc-box-title">
          <Wallet />
          Pagamento desta compra
        </p>
        <p className="pxc-sub">Como deseja pagar {brl(total)}?</p>
        <div className="pxc-radios" role="radiogroup" aria-label="Forma de pagamento">
          <button
            type="button"
            role="radio"
            aria-checked={method === "wallet"}
            onClick={() => setMethod("wallet")}
            className={`pxc-radio pxc-pay ${method === "wallet" ? "is-on" : ""}`}
          >
            <i />
            <Wallet className="pxc-pay-ic" />
            <span>
              <b className="block">Saldo da conta</b>
              <small>
                {!walletEnabled
                  ? "Em liberação"
                  : after < 0
                    ? "Saldo insuficiente para esta compra."
                    : "Débito imediato do seu saldo."}
              </small>
            </span>
            <span className="text-right text-xs">
              <span className="block">
                Saldo disponível <b>{brl(balance)}</b>
              </span>
              <span className="block">
                Após a compra <b className={after < 0 ? "pxc-neg" : "pxc-pos"}>{brl(after)}</b>
              </span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={method === "pix"}
            onClick={() => setMethod("pix")}
            className={`pxc-radio pxc-pay ${method === "pix" ? "is-on" : ""}`}
          >
            <i />
            <QrCode className="pxc-pay-ic" />
            <span>
              <b className="block">PIX</b>
              <small>
                {pixEnabled
                  ? "QR Code válido por 3 minutos."
                  : "PIX indisponível no momento. Use o saldo da conta."}
              </small>
            </span>
          </button>
        </div>
        <p className="pxc-note">
          <Info />
          {method === "wallet"
            ? "O valor é debitado do saldo da sua conta logo após a confirmação."
            : "O pedido é confirmado assim que o PIX for compensado."}
        </p>
      </div>
      {children}
    </div>
  );
}

/* ---------------- Resumo lateral ---------------- */
const PROXY_COUPON_FIELD = true;

export function CheckoutSummary({
  plan,
  rows,
  quote,
  coupon,
  onCoupon,
  couponBusy,
  couponError,
  onClearCoupon,
  balance,
  step,
  cta,
  warning,
}: {
  plan: KindPlan | undefined;
  rows: Array<[string, string]>;
  quote: KindQuote;
  coupon: { code: string; discountCents: number } | null;
  onCoupon: (code: string) => void;
  couponBusy: boolean;
  couponError: string;
  onClearCoupon: () => void;
  balance: number | null;
  step: number;
  cta?: ReactNode;
  warning?: ReactNode;
}) {
  const [code, setCode] = useState("");
  const [open, setOpen] = useState(false);
  const subtotal = quote.ok ? quote.totalCents : 0;
  const discount = coupon?.discountCents ?? 0;
  const total = subtotal - discount;
  const adds = quote.ok
    ? quote.lines
        .filter((l) => !/base|tráfego|por proxy/i.test(l.label))
        .reduce((a, l) => a + l.cents, 0) * (quote.units || 1)
    : 0;
  return (
    <aside className={`pxc-summary ${open ? "is-open" : ""}`} aria-label="Resumo do pedido">
      <button
        type="button"
        className="pxc-sum-mobile"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span>
          Total <b>{brl(total)}</b>
        </span>
        <span>
          {open ? "Ocultar resumo" : "Ver resumo"}{" "}
          <ChevronDown className={open ? "rotate-180" : ""} />
        </span>
      </button>
      <div className="pxc-sum-body">
        <p className="pxc-kicker">Resumo</p>
        <dl className="pxc-rows">
          <div>
            <dt>Plano</dt>
            <dd>{plan?.public_name ?? "—"}</dd>
          </div>
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {quote.ok && (
          <dl className="pxc-rows pxc-rows-money">
            <div>
              <dt>Subtotal</dt>
              <dd>{brl(subtotal - adds)}</dd>
            </div>
            {adds > 0 && (
              <div>
                <dt>Adicionais</dt>
                <dd>{brl(adds)}</dd>
              </div>
            )}
            {discount > 0 && (
              <div>
                <dt>
                  Cupom {coupon?.code}{" "}
                  <button type="button" className="pxc-link !text-[11px]" onClick={onClearCoupon}>
                    remover
                  </button>
                </dt>
                <dd className="pxc-pos">−{brl(discount)}</dd>
              </div>
            )}
          </dl>
        )}
        {/* Só cupons exclusivos de Proxy valem (ex.: AMORIM5); o servidor recusa os demais. */}
        {PROXY_COUPON_FIELD && !coupon && quote.ok && (
          <form
            className="pxc-coupon"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) onCoupon(code);
            }}
          >
            <label className="sr-only" htmlFor="pxc-coupon">
              Cupom de desconto
            </label>
            <span>
              <Tag />
              <input
                id="pxc-coupon"
                placeholder="Cupom de desconto"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={40}
              />
            </span>
            <button type="submit" disabled={couponBusy || !code.trim()}>
              {couponBusy ? "..." : "Aplicar"}
            </button>
          </form>
        )}
        {couponError && <p className="pxc-err-text">{couponError}</p>}
        <div className="pxc-total" aria-live="polite">
          <span>Total</span>
          <strong>{quote.ok ? brl(total) : "—"}</strong>
        </div>
        {quote.ok && (
          <p className="pxc-tiny">
            {quote.units} × {brl(quote.unitCents)}
            {discount ? ` − ${brl(discount)}` : ""} · {quote.cycleDays} dias
          </p>
        )}
        {!quote.ok && plan && step > 0 && <p className="pxc-tiny">{quote.reason}</p>}
        {balance != null && quote.ok && (
          <dl className="pxc-rows pxc-rows-money">
            <div>
              <dt>Saldo atual</dt>
              <dd>{brl(balance)}</dd>
            </div>
            <div>
              <dt>Saldo após</dt>
              <dd className={balance - total < 0 ? "pxc-neg" : "pxc-pos"}>
                {brl(balance - total)}
              </dd>
            </div>
          </dl>
        )}
        {warning}
        {cta}
        {step === 3 && (
          <div className="pxc-trust">
            <p>
              <Lock />
              Pagamento seguro
            </p>
            <p>
              <Users />
              Credenciais no painel da sua conta
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}

export function StepNav({
  step,
  canNext,
  onBack,
  onNext,
}: {
  step: number;
  canNext: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <div className="pxc-nav">
      <button type="button" className="pxc-back" onClick={onBack}>
        ‹ Anterior
      </button>
      {step < 3 && (
        <button type="button" className="pxc-cta" disabled={!canNext} onClick={onNext}>
          Continuar <ChevronRight />
        </button>
      )}
    </div>
  );
}
