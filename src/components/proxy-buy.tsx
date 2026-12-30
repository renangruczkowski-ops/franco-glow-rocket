import { useAuth } from "@/lib/auth-context";
import { CustomerAccountNav } from "@/components/dashboard-shell";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  CircleHelp,
  Code2,
  Globe,
  Globe2,
  LayoutGrid,
  Lock,
  MapPin,
  MessageCircle,
  Plug,
  RefreshCw,
  Server,
  ShieldCheck,
  Gauge,
  Home,
  Wifi,
  Zap,
  EyeOff,
  Headphones,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import type { KindPlan } from "@/lib/proxy-pricing";

/* ---------- Conteúdo visual fixo dos 4 produtos (copy aprovada) ---------- */
export type ProxyProductId = "v6" | "v4" | "isp" | "res";
type Product = {
  id: ProxyProductId;
  tone: string;
  code: string;
  badges: Array<{ label: string; solid?: boolean }>;
  title: string;
  subtitle: string;
  description: string;
  Icon: typeof Server;
  price: string;
  unit: string;
  metrics?: Array<[string, string]>;
  locations?: string[];
  protocols?: Array<{ label: string; tag?: string; extra?: string }>;
  benefits: string[];
  alert?: string;
};
export const PROXY_PRODUCTS: Product[] = [
  {
    id: "v6",
    tone: "v6",
    code: "FRC-V6",
    badges: [{ label: "PRO", solid: true }],
    title: "PROXY IPV6",
    subtitle: "Ideal para contingência no Facebook. 5x mais barato.",
    Icon: Server,
    description:
      "Pool de bilhões de IPv6 usado por gestores de tráfego para contingência em Facebook Ads, Google Ads, entre outros — rotação ampla de endereços que reduz a repetição de IPs entre perfis.",
    metrics: [
      ["Pool", "Bilhões"],
      ["Protocolo", "HTTP/SOCKS5"],
      ["Uptime", "99.9%"],
    ],
    locations: ["Brazil", "Estados Unidos", "Inglaterra", "Portugal"],
    protocols: [{ label: "HTTP" }, { label: "HTTP + SOCKS5", tag: "HÍBRIDO · ULTRA" }],
    benefits: [
      "Contingência para Facebook Ads e outras plataformas.",
      "Pool de IPs com larga escala.",
      "Cota de troca grátis por proxy.",
    ],
    price: "13,90",
    unit: "/IP/mês",
  },
  {
    id: "v4",
    tone: "v4",
    code: "FRC-V4",
    badges: [{ label: "ULTRA", solid: true }, { label: "Recomendado para WhatsApp" }],
    title: "Proxy IPV4",
    subtitle: "O cavalo de batalha, compatibilidade para qualquer demanda.",
    Icon: Activity,
    description:
      "IPs dedicados com qualidade, conexão estável de baixa latência. Ideal para automação e operações que não tenha compatibilidade com IPv6.",
    metrics: [
      ["POOL de IPs", "Gigante"],
      ["Latência", "25ms"],
      ["Uptime", "99.9%"],
    ],
    locations: ["Brazil", "Estados Unidos", "Inglaterra", "Portugal"],
    protocols: [{ label: "HTTP + SOCKS5", tag: "INCLUSO" }],
    benefits: ["IPs dedicados", "Cota de trocas gratís", "100% de compatibilidade"],
    price: "19,90",
    unit: "/IP/mês",
  },
  {
    id: "isp",
    tone: "isp",
    code: "RESIDENCIAL FIXO",
    badges: [{ label: "TURBO", solid: true }],
    title: "PROXY ISP",
    subtitle: "IP residencial fixo com alta velocidade de Navegação.",
    Icon: Globe,
    description:
      "O melhor dos dois mundos: a reputação de um IP residencial/ISP com a estabilidade e a velocidade de um datacenter. IP fixo dedicado, perfeito para gerenciar contas, e-commerce e operações que exigem o mesmo IP o tempo todo.",
    locations: [
      "Brasil",
      "Áustria",
      "Canadá",
      "República Tcheca",
      "França",
      "Alemanha",
      "Hong Kong",
      "Índia",
      "Israel",
      "Itália",
      "Japão",
      "Coreia do Sul",
      "Letônia",
      "Holanda",
      "Polônia",
      "Romênia",
      "Singapura",
      "Espanha",
      "Taiwan",
      "Tailândia",
      "Turquia",
      "Ucrânia",
      "Reino Unido",
      "Estados Unidos",
    ],
    benefits: [
      "IP estático dedicado, só seu",
      "Reputação residencial + banda de datacenter",
      "Sem rotação — o mesmo IP confiável sempre",
      "HTTP e SOCKS5",
    ],
    alert:
      "Este serviço de proxy não tem compatibilidade com o WhatsApp. O proxy indicado para WhatsApp é o Proxy IPv4.",
    price: "24,90",
    unit: "/IP/mês",
  },
  {
    id: "res",
    tone: "res",
    code: "RESIDENCIAL ROTATIVO",
    badges: [],
    title: "PROXY RESIDENCIAL",
    subtitle: "IP de internet residencial real. Passa onde proxy de datacenter é bloqueado.",
    Icon: Wifi,
    description:
      "Saída por conexões residenciais reais de operadoras em mais de 108 países. Como o tráfego parte de um IP doméstico legítimo, você atravessa antifraude e geobloqueios que barram datacenter — ideal para scraping, verificação de anúncios, sneakers e automações sensíveis.",
    benefits: ["Origem residencial real", "Geografia definida no painel", "HTTP + SOCKS5"],
    price: "14,90",
    unit: "/1 GB/mês",
  },
];

const FLAG: Record<string, string> = {
  brazil: "br",
  brasil: "br",
  "estados unidos": "us",
  inglaterra: "gb",
  "reino unido": "gb",
  portugal: "pt",
  áustria: "at",
  canadá: "ca",
  "república tcheca": "cz",
  frança: "fr",
  alemanha: "de",
  "hong kong": "hk",
  índia: "in",
  israel: "il",
  itália: "it",
  japão: "jp",
  "coreia do sul": "kr",
  letônia: "lv",
  holanda: "nl",
  polônia: "pl",
  romênia: "ro",
  singapura: "sg",
  espanha: "es",
  taiwan: "tw",
  tailândia: "th",
  turquia: "tr",
  ucrânia: "ua",
};
const Flag = ({ name }: { name: string }) => {
  const c = FLAG[name.toLowerCase()];
  return c ? (
    <img
      src={`https://flagcdn.com/w40/${c}.png`}
      alt=""
      width={20}
      height={14}
      loading="lazy"
      className="pxb-flag"
    />
  ) : (
    <Globe2 className="size-4" />
  );
};

/** Encontra o plano real (API/banco) que corresponde a cada produto visual. */
export function planFor(id: ProxyProductId, plans: KindPlan[]): KindPlan | undefined {
  const ok = (p: KindPlan) => !p.unavailable_reason;
  const txt = (p: KindPlan) => `${p.code} ${p.public_name}`.toLowerCase();
  const pick = (f: (p: KindPlan) => boolean) => plans.find((p) => f(p) && ok(p)) ?? plans.find(f);
  if (id === "v6") return pick((p) => p.product_kind === "datacenter" && /v6/.test(txt(p)));
  if (id === "v4") return pick((p) => p.product_kind === "datacenter" && /v4/.test(txt(p)));
  if (id === "isp") return pick((p) => p.product_kind === "isp");
  return pick((p) => p.product_kind === "residential");
}

/* ---------- Shell: barra superior e rodapé padrão da Franco ---------- */
export function ProxyPanelShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="pxb-root">
      <SiteHeader />
      {/* Cliente logado vê o mesmo menu "Minha conta" do painel; visitante, a página pública. */}
      {user ? (
        <CustomerAccountNav>
          <div className="pxb-content pxb-content-in-account">{children}</div>
        </CustomerAccountNav>
      ) : (
        <main className="pxb-content">{children}</main>
      )}
      <SiteFooter />
    </div>
  );
}

/* ---------- Banner ---------- */
export function ProxyBanner() {
  const nodes = [
    ["v6", 18, 30],
    ["v4", 42, 70],
    ["isp", 66, 26],
    ["res", 86, 62],
  ] as const;
  return (
    <section className="pxb-banner" aria-label="Proxy Franco">
      <div className="pxb-banner-copy">
        <p className="pxb-eyebrow">// Franco Proxy</p>
        <h1>Conexões dedicadas para operar sem parar.</h1>
        <p>
          IPv6, IPv4, ISP e Residencial em um só lugar, com credenciais no painel da sua conta
          Franco.
        </p>
        <div className="pxb-banner-tags">
          {PROXY_PRODUCTS.map((x) => (
            <span key={x.id} className={`pxb-tone-${x.tone}`}>
              <i />
              {x.title.replace(/proxy /i, "")}
            </span>
          ))}
        </div>
      </div>
      <div className="pxb-banner-art" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {nodes.slice(1).map((n, i) => (
            <line
              key={i}
              x1={nodes[i]![1]}
              y1={nodes[i]![2]}
              x2={n[1]}
              y2={n[2]}
              className="pxb-banner-line"
            />
          ))}
          <line x1={18} y1={30} x2={66} y2={26} className="pxb-banner-line" />
          <line x1={42} y1={70} x2={86} y2={62} className="pxb-banner-line" />
        </svg>
        {nodes.map(([t, x, y], i) => (
          <span
            key={t}
            className={`pxb-node pxb-tone-${t}`}
            style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.6}s` }}
          >
            <i />
          </span>
        ))}
        <span className="pxb-ip" style={{ left: "8%", top: "52%" }}>
          2804:9c4::a1
        </span>
        <span className="pxb-ip" style={{ left: "52%", top: "8%" }}>
          189.45.12.7
        </span>
        <span className="pxb-ip" style={{ left: "60%", top: "84%" }}>
          HTTP · SOCKS5
        </span>
      </div>
    </section>
  );
}

/* ---------- Como funciona ---------- */
export function ProxyHowItWorks() {
  const steps = [
    { n: "01", t: "Escolha o produto", c: "O tipo de IP e a quantidade.", I: Server },
    { n: "02", t: "Ative na hora", c: "Pagou, as credenciais já aparecem no painel.", I: Zap },
    {
      n: "03",
      t: "Conecte e use",
      c: "Host, porta, usuário e senha prontos pra conectar.",
      I: Plug,
    },
  ];
  return (
    <section className="pxb-how" aria-labelledby="pxb-how-title">
      <p className="pxb-eyebrow">// Como funciona</p>
      <h2 id="pxb-how-title" className="pxb-how-title">
        Da escolha ao primeiro IP em segundos
      </h2>
      <ol className="pxb-how-list">
        <span className="pxb-how-track" aria-hidden="true">
          <i />
        </span>
        {steps.map(({ n, t, c, I }) => (
          <li key={n} className="pxb-how-step">
            <span className="pxb-how-icon">
              <I />
              <b>{n}</b>
            </span>
            <strong>{t}</strong>
            <span>{c}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- Stepper ---------- */
const STEP_LABELS = ["Produto", "Finalidade", "Quantidade", "Resumo"];
const STEP_TITLES = ["Escolha do produto", "Finalidade", "Quantidade", "Resumo"];
export function ProxyStepper({ step }: { step: number }) {
  return (
    <>
      <ol className="pxb-stepper" aria-label="Etapas da contratação">
        {STEP_LABELS.map((l, i) => (
          <li
            key={l}
            aria-current={i === step ? "step" : undefined}
            className={i === step ? "is-on" : i < step ? "is-done" : ""}
          >
            <span>{i < step ? <Check /> : i + 1}</span>
            {l}
          </li>
        ))}
      </ol>
      <div className="pxb-stepbar">
        <p>
          Passo {step + 1} de 4 · {STEP_TITLES[step]}
        </p>
        {step === 0 && (
          <span className="pxb-online">
            <i />
            Todos online
          </span>
        )}
      </div>
    </>
  );
}

/* ---------- Passo 1: seletor + painel ---------- */
const RES_PACKS = [
  { gb: 1, price: "R$ 14,90/mês" },
  { gb: 5, price: "R$ 59,90/mês", rec: true },
  { gb: 20, price: "R$ 259,90/mês" },
  { gb: 100, price: "R$ 1.197,00/mês" },
];
const RES_PACK_CENTS: Record<number, number> = { 1: 1490, 5: 5990, 20: 25990, 100: 119700 };

export function ProxyProductStep({
  plans,
  onContract,
}: {
  plans: KindPlan[];
  onContract: (plan: KindPlan) => void;
}) {
  const [sel, setSel] = useState<ProxyProductId>("v6");
  const [loc, setLoc] = useState<Record<string, string>>({});
  const [proto, setProto] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<"rot" | "sticky">("rot");
  const [pack, setPack] = useState(1);
  const p = PROXY_PRODUCTS.find((x) => x.id === sel)!;
  const plan = planFor(sel, plans);
  const available = Boolean(plan && !plan.unavailable_reason);
  const { user } = useAuth();
  const navigate = useNavigate();
  // Visitante vê o catálogo completo; ao clicar para comprar, vai para o login e volta para /proxy.
  const goLogin = () => {
    sessionStorage.setItem("franco-login-destination", "/proxy");
    void navigate({ to: "/login" });
  };
  const curLoc = loc[sel] ?? p.locations?.[0];
  const curProto = proto[sel] ?? 0;
  return (
    <>
      <div className="pxb-buy">
        <div
          className="pxb-list"
          role="tablist"
          aria-label="Produtos Proxy"
          aria-orientation="vertical"
          onKeyDown={(e) => {
            const keys = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];
            if (!keys.includes(e.key)) return;
            e.preventDefault();
            const ids = PROXY_PRODUCTS.map((x) => x.id);
            const i = ids.indexOf(sel);
            const n =
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? ids.length - 1
                  : (i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1) + ids.length) %
                    ids.length;
            setSel(ids[n]!);
            (
              e.currentTarget.querySelector(`#pxb-tab-${ids[n]}`) as HTMLButtonElement | null
            )?.focus();
          }}
        >
          {PROXY_PRODUCTS.map((x) => {
            const on = x.id === sel;
            return (
              <button
                key={x.id}
                id={`pxb-tab-${x.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="pxb-panel"
                tabIndex={on ? 0 : -1}
                onClick={() => setSel(x.id)}
                className={`pxb-card pxb-tone-${x.tone} ${on ? "is-on" : ""}`}
              >
                <span className="pxb-card-icon">
                  <x.Icon />
                </span>
                <span className="pxb-card-body">
                  <span className="pxb-code">{x.code}</span>
                  {x.badges[0] && <span className="pxb-badge-solid">★ {x.badges[0].label}</span>}
                  <strong>{x.title}</strong>
                  <span className="pxb-card-sub">{x.subtitle}</span>
                </span>
                <span className="pxb-card-price">
                  <b>{x.price}</b>
                  <small>{x.unit}</small>
                </span>
                <span className="pxb-card-mark">{on ? <Check /> : <ChevronRight />}</span>
              </button>
            );
          })}
          <div className="pxb-help">
            <CircleHelp className="size-5" />
            <div>
              <strong>Não sabe qual proxy é compatível para você?</strong>
              <p>Responda algumas perguntas e indicamos o tipo certo antes de você comprar.</p>
              <Link to="/dashboard/proxy/recomendar" className="pxb-help-btn">
                Qual proxy escolher? <ChevronRight className="size-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <section
          role="tabpanel"
          id="pxb-panel"
          aria-labelledby={`pxb-tab-${sel}`}
          tabIndex={0}
          key={sel}
          className={`pxb-panel pxb-tone-${p.tone}`}
        >
          <div className="pxb-panel-top">
            <div className="flex flex-wrap gap-1.5">
              {p.badges.map((b) => (
                <span key={b.label} className={b.solid ? "pxb-badge-solid" : "pxb-badge-outline"}>
                  {b.solid ? "★ " : ""}
                  {b.label}
                </span>
              ))}
              {p.id === "isp" && <span className="pxb-badge-outline">RESIDENCIAL FIXO</span>}
              {p.id === "res" && <span className="pxb-badge-outline">RESIDENCIAL ROTATIVO</span>}
            </div>
            {(p.id === "v6" || p.id === "v4") && <span className="pxb-code">{p.code}</span>}
          </div>
          <div className="pxb-panel-head">
            <span className="pxb-panel-icon">
              <p.Icon />
            </span>
            <div className="min-w-0">
              <h2>{p.title}</h2>
              <p>{p.subtitle}</p>
            </div>
          </div>
          <p className="pxb-desc">{p.description}</p>

          {p.metrics && (
            <div className="pxb-metrics">
              {p.metrics.map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
          )}

          {p.id === "res" && (
            <>
              <div className="pxb-field">
                <p className="pxb-label">Cobertura global</p>
                <div className="pxb-metrics">
                  <div>
                    <span>Países</span>
                    <strong>108+</strong>
                  </div>
                  <div>
                    <span>IPs residenciais</span>
                    <strong>50M+</strong>
                  </div>
                  <div>
                    <span>Cobertura</span>
                    <strong>+100 países</strong>
                  </div>
                </div>
              </div>
              <div className="pxb-field">
                <div className="pxb-modes">
                  <button
                    type="button"
                    aria-pressed={mode === "rot"}
                    onClick={() => setMode("rot")}
                    className={mode === "rot" ? "is-on" : ""}
                  >
                    <strong>ROTATIVA</strong>
                    <span>IP novo a cada request</span>
                    <small>Ideal para scraping em larga escala</small>
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "sticky"}
                    onClick={() => setMode("sticky")}
                    className={mode === "sticky" ? "is-on" : ""}
                  >
                    <strong>STICKY</strong>
                    <span>IP fixo por até 6 horas</span>
                    <small>Ideal para sessões persistentes</small>
                  </button>
                </div>
              </div>
            </>
          )}

          {p.locations && (
            <div className="pxb-field">
              <p className="pxb-label">{p.id === "isp" ? "Localizações" : "Localização"}</p>
              <div className="pxb-chips">
                {p.locations.map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={curLoc === l}
                    onClick={() => setLoc({ ...loc, [sel]: l })}
                    className={`pxb-chip ${curLoc === l ? "is-on" : ""}`}
                  >
                    <Flag name={l} />
                    {l}
                    {curLoc === l && <Check className="size-3.5" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {p.protocols && (
            <div className="pxb-field">
              <p className="pxb-label">Protocolo</p>
              <div className="pxb-chips">
                {p.protocols.map((x, i) => (
                  <button
                    key={x.label}
                    type="button"
                    aria-pressed={curProto === i}
                    onClick={() => setProto({ ...proto, [sel]: i })}
                    className={`pxb-chip ${curProto === i ? "is-on" : ""}`}
                  >
                    <Zap className="size-3.5" />
                    {x.label}
                    {x.tag && <em>{x.tag}</em>}
                    {x.extra && <small>{x.extra}</small>}
                    {curProto === i && <Check className="size-3.5" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          <ul className="pxb-benefits">
            {p.benefits.map((b) => (
              <li key={b}>
                <Check />
                {b}
              </li>
            ))}
          </ul>
          {p.alert && (
            <p className="pxb-alert">
              <AlertTriangle className="size-4 shrink-0" />
              {p.alert}
            </p>
          )}

          {p.id === "res" && (
            <div className="pxb-field">
              <div className="flex items-baseline justify-between">
                <p className="pxb-label">Pacote de tráfego</p>
                <span className="pxb-code">Pacotes fixos de GB</span>
              </div>
              <div className="pxb-packs">
                {RES_PACKS.map((x) => (
                  <button
                    key={x.gb}
                    type="button"
                    aria-pressed={pack === x.gb}
                    onClick={() => setPack(x.gb)}
                    className={pack === x.gb ? "is-on" : ""}
                  >
                    {x.rec && <em>RECOMENDADO</em>}
                    <strong>{x.gb} GB</strong>
                    <span>{x.price}</span>
                  </button>
                ))}
                <div className="pxb-pack-custom">
                  <strong>Personalizado</strong>
                  <span>Indisponível no momento</span>
                </div>
              </div>
            </div>
          )}

          <footer className="pxb-price">
            {p.id === "res" ? (
              <div>
                <span className="pxb-label">Total mensal</span>
                <p>
                  <small>R$</small>
                  <b>
                    {((RES_PACK_CENTS[pack] ?? 0) / 100).toLocaleString("pt-BR", {
                      minimumFractionDigits: 2,
                    })}
                  </b>
                  <small>/mês</small>
                </p>
                <span className="pxb-price-note">Pacote de {pack} GB por mês</span>
              </div>
            ) : (
              <div>
                <span className="pxb-label">A partir de</span>
                <p>
                  <small>R$</small>
                  <b>{p.price}</b>
                  <small>{p.unit}</small>
                </p>
              </div>
            )}
            <div className="text-right">
              {!user ? (
                <>
                  <button type="button" className="pxb-cta" onClick={goLogin}>
                    Contratar agora <ChevronRight className="size-4" />
                  </button>
                  <p className="pxb-price-note mt-1">Entre na sua conta para comprar</p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="pxb-cta"
                    disabled={!available}
                    onClick={() => plan && onContract(plan)}
                  >
                    Contratar agora <ChevronRight className="size-4" />
                  </button>
                  {!available && <p className="pxb-price-note mt-1">Indisponível no momento</p>}
                </>
              )}
            </div>
          </footer>
        </section>
      </div>
      <ProxyFeatures id={sel} />
    </>
  );
}

/* ---------- Seções explicativas por produto (conteúdo do vídeo de referência) ---------- */
type Feat = {
  I: typeof Server;
  t: string;
  c: string;
  tags?: string[];
  wide?: boolean;
  art?: "geo" | "rot";
};
const FEATURES: Record<
  ProxyProductId,
  { title: string; lead?: string; items: Feat[]; why?: Array<[string, string]> }
> = {
  v6: { title: "", items: [] },
  v4: {
    title: "IPv4 para qualquer demanda",
    lead: "Muitos sites, plataformas e sistemas ainda só aceitam IPv4. Com um IP brasileiro fixo e exclusivo você roda em qualquer lugar — de APIs de WhatsApp a painéis com whitelisting por IP.",
    items: [
      {
        I: Globe,
        t: "Plataformas sem IPv6",
        c: "Sites e sistemas que só falam IPv4 — onde o IPv6 simplesmente não conecta.",
        wide: true,
      },
      {
        I: MessageCircle,
        t: "WhatsApp em escala",
        c: "IP BR fixo e exclusivo por instância, pronto para integrações.",
        wide: true,
      },
      { I: Lock, t: "Whitelisting por IP", c: "APIs e painéis que liberam acesso por IP fixo." },
      { I: LayoutGrid, t: "Google, TikTok, Meta", c: "Fluxos que ainda exigem IPv4 pra rodar." },
      { I: Server, t: "Sistemas legados", c: "Integrações antigas que não falam IPv6." },
      { I: Code2, t: "HTTP & SOCKS5", c: "", tags: ["HTTP", "SOCKS5"] },
    ],
    why: [
      ["Compatibilidade máxima", "funciona onde o IPv6 ainda não é aceito"],
      ["IP brasileiro fixo e exclusivo", "não muda e não é compartilhado"],
      ["SOCKS5 e HTTP nativos", "plug direto em qualquer ferramenta"],
      ["Sessão estável", "ideal pra whitelisting e contas que não podem cair"],
      ["Reputação limpa", "IP sem histórico de abuso de terceiros"],
    ],
  },
  isp: {
    title: "IP fixo com cara de residencial",
    items: [
      {
        I: Lock,
        t: "IP dedicado fixo",
        c: "Um IP exclusivamente seu, que não muda — sem compartilhar com ninguém.",
        wide: true,
      },
      { I: Home, t: "Reputação residencial", c: "Sai como ISP real, não datacenter genérico." },
      { I: Gauge, t: "Velocidade de datacenter", c: "Banda e estabilidade de datacenter." },
      {
        I: ShieldCheck,
        t: "Sem rotação",
        c: "O mesmo IP confiável o tempo todo — ideal pra gerenciar contas.",
        wide: true,
      },
      { I: Code2, t: "HTTP & SOCKS5", c: "", tags: ["HTTP", "SOCKS5"] },
      { I: MapPin, t: "Localizações selecionáveis", c: "Escolha a região no painel." },
    ],
  },
  res: {
    title: "Feito pra operar com precisão",
    items: [
      {
        I: MapPin,
        t: "Geo até a cidade",
        c: "País, estado, cidade e ASN — o IP é exatamente do público-alvo.",
        wide: true,
        art: "geo",
      },
      {
        I: RefreshCw,
        t: "Rotativa ou fixa",
        c: "IP novo a cada request, ou sessão fixa.",
        wide: true,
        art: "rot",
      },
      {
        I: EyeOff,
        t: "Indetectável",
        c: "Passa por antifraude, captcha e geobloqueio.",
        tags: ["antifraude", "captcha", "geobloqueio"],
        wide: true,
      },
      { I: Code2, t: "HTTP & SOCKS5", c: "", tags: ["HTTP", "SOCKS5"] },
      { I: Headphones, t: "Suporte humano", c: "Em português, por quem entende da operação." },
    ],
  },
};

function ProxyFeatures({ id }: { id: ProxyProductId }) {
  const p = PROXY_PRODUCTS.find((x) => x.id === id)!;
  if (id === "v6") return <ContingencyDemo />;
  const f = FEATURES[id];
  return (
    <section key={id} className={`pxb-feat pxb-tone-${p.tone}`}>
      <p className="pxb-eyebrow">// Recursos</p>
      <h2 className="pxb-feat-title">{f.title}</h2>
      {f.lead && <p className="pxb-feat-lead">{f.lead}</p>}
      <div className="pxb-feat-grid">
        {f.items.map((x, i) => (
          <article
            key={x.t}
            className={`pxb-feat-card ${x.wide ? "is-wide" : ""}`}
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <span className="pxb-feat-icon">
              <x.I />
            </span>
            <h3>{x.t}</h3>
            {x.c && <p>{x.c}</p>}
            {x.tags && (
              <div className="pxb-feat-tags">
                {x.tags.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            )}
            {x.art === "geo" && <GeoArt />}
            {x.art === "rot" && <RotArt />}
          </article>
        ))}
      </div>
      {f.why && (
        <div className="pxb-why">
          <h3>Por que um IPv4 dedicado</h3>
          <ul>
            {f.why.map(([b, t]) => (
              <li key={b}>
                <Check />
                <span>
                  <b>{b}</b> — {t}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function GeoArt() {
  const rows = [
    ["País", "Brasil"],
    ["Estado", "São Paulo"],
    ["Cidade", "Campinas"],
    ["ASN", "AS28573"],
  ];
  return (
    <div className="pxb-geo">
      {rows.map(([k, v], i) => (
        <div key={k} style={{ animationDelay: `${i * 0.5}s` }}>
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  );
}
function RotArt() {
  return (
    <div className="pxb-rot">
      <span>Rotativa</span>
      <span>Fixa</span>
      <i />
    </div>
  );
}

function ContingencyDemo() {
  const rows = [
    ["Conta Ads 01", "2804:9c4::a1"],
    ["Conta Ads 02", "2804:9c4::a2"],
    ["Conta Ads 03", ""],
    ["Conta Ads 04", "2804:9c4::a4"],
  ];
  return (
    <section className="pxb-feat pxb-tone-v6">
      <p className="pxb-eyebrow">// Contingência</p>
      <h2 className="pxb-feat-title">Sua operação de contas não pode parar</h2>
      <p className="pxb-feat-lead">
        Quem gerencia muitas contas em Facebook, YouTube e Google vive sob risco de restrição. Com o
        pool IPv6 você mantém IPs limpos de reserva: se um endereço cai, outro entra na hora — e
        nenhuma conta fica parada.
      </p>
      <div className="pxb-plats">
        {["Facebook / Meta", "YouTube", "Google"].map((x) => (
          <span key={x}>
            <i />
            {x}
          </span>
        ))}
      </div>
      <div className="pxb-term">
        <div className="pxb-term-bar">
          <span className="pxb-dots">
            <i />
            <i />
            <i />
          </span>
          painel · gestão de contas
          <span className="pxb-live">
            <i />
            ao vivo
          </span>
        </div>
        <div className="pxb-term-head">
          <span>Conta</span>
          <span>IP dedicado</span>
          <span>Status</span>
        </div>
        {rows.map(([n, ip]) => (
          <div key={n} className={`pxb-term-row ${ip ? "" : "is-swap"}`}>
            <span className="flex items-center gap-2.5">
              <i className="pxb-acc" />
              {n}
            </span>
            {ip ? (
              <span className="pxb-mono">{ip}</span>
            ) : (
              <span className="pxb-mono pxb-swap">
                <s>2804:9c4::a3</s>
                <ArrowRight className="size-3.5" />
                <b>2804:9c4::f9</b>
              </span>
            )}
            {ip ? (
              <span className="pxb-st">
                <i />
                Ativa
              </span>
            ) : (
              <span className="pxb-st pxb-st-res">
                <i />
                <em className="pxb-st-a">Restrito</em>
                <em className="pxb-st-b">Reserva ativada</em>
              </span>
            )}
          </div>
        ))}
        <p className="pxb-term-foot">
          <ShieldCheck className="size-4" />
          IP restrito? A reserva entra automaticamente — a conta continua rodando, sem intervenção
          manual.
        </p>
      </div>
    </section>
  );
}
