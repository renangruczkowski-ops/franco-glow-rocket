import { SmsViewTabs } from "./view-tabs";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowRight,
  Check,
  Heart,
  MessageSquare,
  Search,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSmsCatalog, purchaseSms, setSmsFavorite } from "@/lib/sms-brasil.functions";
import { useAuth } from "@/lib/auth-context";
import { money, type SmsService } from "@/lib/sms-brasil/domain";
import { SmsError, useSmsAccount, WalletStrip } from "./shared";
import cover from "@/assets/sms-brasil-cover.jpg";

export function SmsCatalog() {
  const get = useServerFn(getSmsCatalog);
  const purchase = useServerFn(purchaseSms);
  const favorite = useServerFn(setSmsFavorite);
  const qc = useQueryClient();
  const account = useSmsAccount();
  const { user } = useAuth();
  const navigate = useNavigate();
  const catalog = useQuery({
    queryKey: ["sms-catalog"],
    queryFn: () => get(),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("name");
  const [limit, setLimit] = useState(24);
  const [selection, setSelection] = useState<SmsService | null>(null);
  const [permitted, setPermitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [purchaseError, setPurchaseError] = useState("");
  const [key, setKey] = useState("");
  const services = useMemo(
    () =>
      (catalog.data?.services ?? [])
        .filter(
          (s) =>
            s.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")) &&
            (category === "all" ||
              (category === "popular" && s.popular) ||
              (category === "favorites" && account.data?.favorites.includes(s.code))),
        )
        .sort((a, b) =>
          sort === "popular"
            ? Number(b.popular) - Number(a.popular) || a.name.localeCompare(b.name)
            : a.name.localeCompare(b.name),
        ),
    [catalog.data, search, category, sort, account.data],
  );
  function select(service: SmsService) {
    if (!user) {
      window.sessionStorage.setItem("franco-login-destination", "/sms");
      void navigate({ to: "/login" });
      return;
    }
    setSelection(service);
    setPermitted(false);
    setPurchaseError("");
    setKey(crypto.randomUUID());
  }
  async function confirm() {
    if (!selection || busy || !permitted) return;
    setBusy(true);
    setPurchaseError("");
    try {
      await purchase({
        data: { service: selection.code, idempotencyKey: key, confirmed: true, permittedUse: true },
      });
    } catch (e) {
      setPurchaseError(
        e instanceof Error ? e.message : "Compra não realizada. Nenhum valor descontado.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function toggleFavorite(s: SmsService) {
    if (!user) {
      toast.info("Entre para salvar favoritos.");
      return;
    }
    try {
      await favorite({
        data: { service: s.code, favorite: !account.data?.favorites.includes(s.code) },
      });
      await qc.invalidateQueries({ queryKey: ["sms-account"] });
    } catch {
      toast.error("Não foi possível atualizar o favorito.");
    }
  }
  return (
    <main>
      <div
        role="status"
        className="border-b border-warning/20 bg-warning/5 px-5 py-3 text-center text-sm text-warning"
      >
        SMS Brasil em preparação. Compras, aquisição de números e recebimento automático ainda não
        liberados.
      </div>
      <section className="sms-cover relative isolate overflow-hidden border-b border-border">
        <img
          src={cover}
          alt="Smartphone com mensagens ilustrativas e bandeira do Brasil"
          width={1536}
          height={1024}
          fetchPriority="high"
          className="absolute inset-0 -z-20 h-full w-full object-cover"
        />
        <div className="sms-cover-shade absolute inset-0 -z-10" />
        <div className="mx-auto max-w-7xl px-5 py-14 sm:py-20 lg:px-8">
          <div className="max-w-xl">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase text-primary">
              <span aria-label="Brasil">🇧🇷</span> NÚMEROS BRASILEIROS
            </p>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight sm:text-5xl">
              Números SMS Brasil
            </h1>
            <p className="mt-4 max-w-sm text-base leading-relaxed text-muted-foreground">
              Seu número brasileiro.
              <br />
              Seu código, no mesmo lugar.
            </p>
            <div className="mt-7 flex items-end gap-3">
              <p className="text-5xl font-extrabold text-primary">R$ 1,00</p>
              <span className="pb-1 text-sm text-muted-foreground">por ativação</span>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button
                className="h-12"
                onClick={() =>
                  document.getElementById("sms-services")?.scrollIntoView({
                    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                      ? "instant"
                      : "smooth",
                  })
                }
              >
                Escolher serviço <ArrowDown />
              </Button>
              <Button asChild variant="outline" className="h-12">
                <Link to="/sms/ativacoes">
                  Minhas ativações <ArrowRight />
                </Link>
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap gap-5 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Smartphone className="size-4 text-sms-secondary" />
                Brasil
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="size-4 text-sms-secondary" />
                Carteira Franco
              </span>
              <span className="flex items-center gap-1.5">
                <MessageSquare className="size-4 text-sms-secondary" />
                Recebimento online
              </span>
            </div>
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <WalletStrip />
        <section id="sms-services" className="scroll-mt-20 py-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase text-sms-secondary">
                CATÁLOGO / BRASIL
              </p>
              <h2 className="mt-2 text-2xl font-bold">Escolha seu serviço</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              {catalog.data?.updatedAt
                ? `Atualizado ${new Date(catalog.data.updatedAt).toLocaleTimeString("pt-BR")}`
                : "Disponibilidade não confirmada"}
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <div className="relative min-w-0 flex-1 basis-64">
              <Search className="absolute left-3 top-3.5 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setLimit(24);
                }}
                placeholder="Buscar serviço"
                aria-label="Buscar serviço SMS"
                className="h-11 pl-10 pr-10"
              />
              {search && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute right-1 top-1"
                  aria-label="Limpar busca"
                  onClick={() => setSearch("")}
                >
                  <X />
                </Button>
              )}
            </div>
            <select
              aria-label="Ordenar serviços"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="sms-select"
            >
              <option value="name">A–Z</option>
              <option value="popular">Populares</option>
            </select>
          </div>
          <SmsViewTabs
            label="Categorias de serviços"
            options={[
              ["all", "Todos"],
              ["popular", "Populares"],
              ["favorites", "Favoritos"],
            ]}
            value={category}
            onChange={(value) => {
              setCategory(value);
              setLimit(24);
            }}
            panelId="sms-catalog-panel"
          />
          <div
            id="sms-catalog-panel"
            role="tabpanel"
            aria-labelledby={`sms-catalog-panel-tab-${category}`}
            tabIndex={0}
          >
            {catalog.isPending ? (
              <div
                role="status"
                aria-label="Carregando serviços"
                className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                {Array.from({ length: 8 }, (_, i) => (
                  <Skeleton key={i} className="sms-service-placeholder rounded-lg" />
                ))}
              </div>
            ) : catalog.error ? (
              <div className="mt-7">
                <SmsError
                  message="Não foi possível consultar os serviços agora."
                  retry={() => void catalog.refetch()}
                />
              </div>
            ) : services.length === 0 ? (
              <div className="my-8 border-y border-border py-14 text-center">
                <MessageSquare className="mx-auto size-10 text-sms-secondary" />
                <h3 className="mt-5 text-xl font-bold">
                  {search || category !== "all"
                    ? "Nenhum serviço encontrado"
                    : "Sem serviços disponíveis no momento"}
                </h3>
                <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
                  {search || category !== "all"
                    ? "Tente outra busca ou consulte todos os serviços."
                    : "A disponibilidade ainda não foi confirmada. Nenhuma compra ou cobrança está liberada."}
                </p>
                <Button
                  variant="outline"
                  className="mt-5 h-11"
                  onClick={() => {
                    setSearch("");
                    setCategory("all");
                    void catalog.refetch();
                  }}
                >
                  Atualizar catálogo
                </Button>
              </div>
            ) : (
              <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {services.slice(0, limit).map((service) => (
                  <article
                    key={service.code}
                    className="sms-service rounded-lg border border-border bg-surface p-5"
                  >
                    <div className="flex items-center justify-between">
                      <div
                        className="flex size-10 items-center justify-center rounded-lg bg-sms-secondary/10 font-bold text-sms-secondary"
                        aria-hidden="true"
                      >
                        {service.name.slice(0, 1)}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Favoritar ${service.name}`}
                        aria-pressed={Boolean(account.data?.favorites.includes(service.code))}
                        onClick={() => void toggleFavorite(service)}
                      >
                        <Heart
                          className={
                            account.data?.favorites.includes(service.code)
                              ? "fill-primary text-primary"
                              : "text-muted-foreground"
                          }
                        />
                      </Button>
                    </div>
                    <h3 className="mt-4 font-bold">{service.name}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      🇧🇷 Brasil · {service.available} disponíveis
                    </p>
                    <div className="mt-5 flex items-center justify-between gap-2">
                      <p className="text-xl font-bold">{money(service.priceCents)}</p>
                      <Button onClick={() => select(service)}>Comprar</Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {services.length > limit && (
              <div className="mt-6 text-center">
                <Button variant="outline" onClick={() => setLimit((n) => n + 24)}>
                  Carregar mais
                </Button>
              </div>
            )}
          </div>
        </section>
        <section className="border-t border-border py-10">
          <h2 className="mb-6 text-xl font-bold">Como funcionará após a liberação</h2>
          <div className="grid gap-8 md:grid-cols-3">
            {[
              [
                "01",
                "Escolher o serviço",
                "A disponibilidade será confirmada para números do Brasil.",
              ],
              [
                "02",
                "Confirmar a compra",
                "O valor será revisado antes de qualquer uso da carteira.",
              ],
              [
                "03",
                "Acompanhar o SMS",
                "Número e código ficarão em Minhas ativações após uma compra válida.",
              ],
            ].map(([n, title, text]) => (
              <div key={n}>
                <p className="font-mono text-sm text-primary">{n}</p>
                <h3 className="mt-3 font-bold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </section>
        <section className="border-t border-border py-10">
          <div className="flex max-w-3xl items-start gap-3">
            <ShieldCheck className="mt-1 size-5 shrink-0 text-sms-secondary" />
            <p className="text-sm leading-relaxed text-muted-foreground">
              Uso permitido apenas conforme as regras do serviço escolhido. Não utilize números
              temporários para contornar verificações de segurança, limites ou restrições de
              terceiros.
            </p>
          </div>
        </section>
        <section className="border-t border-border pb-14 pt-8">
          <h2 className="mb-4 text-xl font-bold">Dúvidas frequentes</h2>
          {[
            ["Quanto custa?", "O preço público é R$ 1,00 por ativação, sem taxas ocultas."],
            ["Onde recebo o código?", "Na página da ativação, disponível na sua conta Franco."],
            [
              "Há garantia de reembolso?",
              "Não. Cancelamento e eventual devolução dependem das regras confirmadas do fornecedor e do estado da ativação.",
            ],
            [
              "Posso comprar agora?",
              "As compras permanecem indisponíveis até a liberação do serviço. Não há desconto de saldo nesta etapa.",
            ],
          ].map(([q, a]) => (
            <details key={q} className="border-b border-border py-4">
              <summary className="cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-ring">
                {q}
              </summary>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">{a}</p>
            </details>
          ))}
        </section>
      </div>
      <Dialog
        open={Boolean(selection)}
        onOpenChange={(open) => {
          if (!open && !busy) setSelection(null);
        }}
      >
        <DialogContent className="sms-theme sms-purchase-modal max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          <DialogHeader>
            <DialogTitle>Confirmar ativação</DialogTitle>
            <DialogDescription>Revise os dados antes de autorizar a compra.</DialogDescription>
          </DialogHeader>
          <dl className="space-y-3 py-3 text-sm">
            <div className="flex justify-between">
              <dt>Serviço</dt>
              <dd>{selection?.name}</dd>
            </div>
            <div className="flex justify-between">
              <dt>País</dt>
              <dd>🇧🇷 Brasil</dd>
            </div>
            <div className="flex justify-between">
              <dt>Saldo disponível</dt>
              <dd>{account.data ? money(account.data.balanceCents) : "Indisponível"}</dd>
            </div>
            <div className="flex justify-between border-t border-border pt-3 font-bold">
              <dt>Total</dt>
              <dd>{money(selection?.priceCents ?? 100)}</dd>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <dt>Saldo após a compra</dt>
              <dd>
                {account.data && account.data.balanceCents >= 100
                  ? money(account.data.balanceCents - 100)
                  : "Saldo insuficiente"}
              </dd>
            </div>
          </dl>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={permitted}
              onChange={(e) => setPermitted(e.target.checked)}
              className="mt-1 accent-primary"
            />
            Confirmo o uso permitido, respeitando as regras do serviço.
          </label>
          <p className="text-sm text-warning">
            Compras ainda não liberadas. Nenhum valor será descontado.
          </p>
          {purchaseError && (
            <p role="alert" className="text-sm text-destructive">
              {purchaseError}
            </p>
          )}
          <div className="sms-purchase-actions flex gap-3">
            <Button
              variant="outline"
              className="h-11 flex-1"
              disabled={busy}
              onClick={() => setSelection(null)}
            >
              Cancelar
            </Button>
            <Button
              className="h-11 flex-1"
              disabled={
                busy ||
                !permitted ||
                !catalog.data?.purchasesEnabled ||
                (account.data?.balanceCents ?? 0) < 100
              }
              onClick={() => void confirm()}
            >
              {busy ? (
                "Solicitando número…"
              ) : (
                <>
                  <Check />
                  Confirmar compra
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
