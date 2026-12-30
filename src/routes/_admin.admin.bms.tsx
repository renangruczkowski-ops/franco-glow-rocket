import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Database, Pencil, Plus, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  adminListBmStock,
  deleteBmStock,
  saveBmStock,
  type AdminBmItem,
} from "@/lib/bm-stock.functions";
import {
  assetTypeLabel,
  autoTitle,
  BM_ASSET_TYPES,
  BM_SALE_MODE_LABEL,
  BM_STATUS_LABEL,
  type BmSaleMode,
  discountPercent,
  formatBmPrice,
  generateMetaDescription,
  type BmAdAccount,
  type BmDetails,
  type BmStatus,
} from "@/lib/bm-stock";

export const Route = createFileRoute("/_admin/admin/bms")({
  head: () => ({
    meta: [
      { title: "BMs com Gastos | Admin Franco" },
      { name: "description", content: "Gerencie o estoque e a loja de BMs com Gastos." },
      { property: "og:title", content: "BMs com Gastos | Admin Franco" },
      { property: "og:description", content: "Estoque de BMs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BmsAdmin,
});

type Draft = {
  id?: string;
  slug: string;
  title: string;
  asset_type: string;
  year: string;
  verified: boolean;
  tier: string;
  price: string;
  promo: string;
  promo_ends_at: string;
  offer_of_day: boolean;
  status: BmStatus;
  sale_mode: BmSaleMode | "";
  info: string;
  details: BmDetails;
  visible: boolean;
  sort_order: string;
};
const money = (c: number | null | undefined) =>
  c === null || c === undefined ? "" : String(c / 100);
const toCents = (s: string) => (s.trim() ? Math.round(Number(s.replace(",", ".")) * 100) : null);
const toNum = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
const localDt = (iso: string | null) =>
  iso
    ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";

const draftOf = (item?: AdminBmItem): Draft => ({
  ...(item?.id ? { id: item.id } : {}),
  slug: item?.slug ?? "",
  title: item?.title ?? "",
  asset_type: item?.asset_type ?? "meta_ads",
  year: item?.year ? String(item.year) : "",
  verified: item?.verified ?? false,
  tier: item?.tier ? String(item.tier) : "",
  price: money(item?.price_cents),
  promo: money(item?.promo_price_cents),
  promo_ends_at: localDt(item?.promo_ends_at ?? null),
  offer_of_day: item?.offer_of_day ?? false,
  status: item?.status ?? "draft",
  sale_mode: item?.sale_mode ?? "",
  info: item?.info ?? "",
  details: item?.details ?? {},
  visible: item?.visible ?? true,
  sort_order: String(item?.sort_order ?? 0),
});

const sel = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

function BmsAdmin() {
  const list = useServerFn(adminListBmStock);
  const save = useServerFn(saveBmStock);
  const remove = useServerFn(deleteBmStock);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [typeF, setTypeF] = useState("");
  const [statusF, setStatusF] = useState("");
  const [tierF, setTierF] = useState("");
  const [modeF, setModeF] = useState("");
  const [view, setView] = useState<"stock" | "sold">("stock");
  const q = useQuery({ queryKey: ["admin-bm-stock"], queryFn: () => list() });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin-bm-stock"] });
    void qc.invalidateQueries({ queryKey: ["bm-stock"] });
    void qc.invalidateQueries({ queryKey: ["bm-item"] });
  };
  const onError = (e: Error) => toast.error(e.message);
  const payload = (d: Draft) => ({
    id: d.id,
    slug: d.slug || undefined,
    title: d.title,
    asset_type: d.asset_type as never,
    year: d.year ? Number(d.year) : null,
    verified: d.verified,
    tier: d.tier ? Number(d.tier) : null,
    price_cents: toCents(d.price),
    promo_price_cents: toCents(d.promo),
    promo_ends_at: d.promo_ends_at ? new Date(d.promo_ends_at).toISOString() : null,
    offer_of_day: d.offer_of_day,
    status: d.status,
    sale_mode: d.sale_mode as BmSaleMode,
    info: d.info,
    details: d.details,
    visible: d.visible,
    sort_order: Number(d.sort_order) || 0,
  });
  const saveM = useMutation({
    mutationFn: (d: Draft) => {
      if (!d.sale_mode) throw new Error("Escolha o tipo de venda antes de salvar.");
      return save({ data: payload(d) });
    },
    onSuccess: () => {
      toast.success("Ativo salvo.");
      setDraft(null);
      refresh();
    },
    onError,
  });
  const toggleM = useMutation({
    mutationFn: (item: AdminBmItem) =>
      save({ data: payload({ ...draftOf(item), visible: !item.visible }) }),
    onSuccess: refresh,
    onError,
  });
  const delM = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Ativo removido.");
      refresh();
    },
    onError,
  });
  const rows = useMemo(() => q.data ?? [], [q.data]);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (view === "sold" ? r.status === "sold" : r.status !== "sold") &&
        (!typeF || r.asset_type === typeF) &&
        (!statusF || r.status === statusF) &&
        (!tierF || String(r.tier ?? "") === tierF) &&
        (!modeF || r.sale_mode === modeF) &&
        (!term || `${r.title} ${r.info} ${r.slug}`.toLowerCase().includes(term)),
    );
  }, [rows, search, typeF, statusF, tierF, modeF, view]);
  const busy = saveM.isPending || toggleM.isPending || delM.isPending;

  return (
    <AdminSection
      icon={Database}
      eyebrow="Loja"
      title="BMs com Gastos"
      description="Loja da página BMs com Gastos (oculta para clientes até você liberar em Visibilidade). Só itens publicados e visíveis aparecem no site."
    >
      <div role="tablist" aria-label="Estoque ou vendidos" className="mb-3 flex gap-2">
        <Button
          role="tab"
          aria-selected={view === "stock"}
          size="sm"
          variant={view === "stock" ? "default" : "outline"}
          onClick={() => setView("stock")}
        >
          Estoque ({rows.filter((r) => r.status !== "sold").length})
        </Button>
        <Button
          role="tab"
          aria-selected={view === "sold"}
          size="sm"
          variant={view === "sold" ? "default" : "outline"}
          onClick={() => setView("sold")}
        >
          Vendidos ({rows.filter((r) => r.status === "sold").length})
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar"
          aria-label="Buscar ativos"
          className="h-9 max-w-xs"
        />
        <select
          value={typeF}
          onChange={(e) => setTypeF(e.target.value)}
          aria-label="Filtrar por categoria"
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Todas as categorias</option>
          {BM_ASSET_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <select
          value={statusF}
          onChange={(e) => setStatusF(e.target.value)}
          aria-label="Filtrar por status"
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Todos os status</option>
          {Object.entries(BM_STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          value={tierF}
          onChange={(e) => setTierF(e.target.value)}
          aria-label="Filtrar por tier"
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Todos os tiers</option>
          {[1, 2, 3, 4, 5].map((t) => (
            <option key={t} value={t}>
              Tier {t}
            </option>
          ))}
        </select>
        <select
          value={modeF}
          onChange={(e) => setModeF(e.target.value)}
          aria-label="Filtrar por tipo de venda"
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Todos os tipos de venda</option>
          {Object.entries(BM_SALE_MODE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Button className="ml-auto" onClick={() => setDraft(draftOf())}>
          <Plus /> Novo ativo
        </Button>
      </div>
      {q.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : q.isError ? (
        <QueryErrorState
          error={q.error}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
          what="o estoque de BMs"
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <p className="border-b border-border bg-background-secondary px-3 py-2 text-xs text-muted-foreground">
            {filtered.length} de {rows.length} ativos
          </p>
          <ol className="divide-y divide-border">
            {filtered.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 bg-surface p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline">{assetTypeLabel(item.asset_type)}</Badge>
                    <Badge
                      variant={
                        item.status === "published"
                          ? "default"
                          : item.status === "sold"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {BM_STATUS_LABEL[item.status]}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={
                        item.sale_mode === "ready_delivery"
                          ? "border-success/50 text-success"
                          : "border-brand/50 text-brand-light"
                      }
                    >
                      {BM_SALE_MODE_LABEL[item.sale_mode]}
                    </Badge>
                    {item.tier && <span>Tier {item.tier}</span>}
                    <span>{formatBmPrice(item.price_cents) ?? "Sem preço"}</span>
                    {item.offer_of_day && <span className="text-brand-light">Oferta do Dia</span>}
                  </div>
                </div>
                <span className="text-xs text-muted-foreground">
                  {item.visible ? "Visível" : "Oculta"}
                </span>
                <Switch
                  aria-label={`Alternar visibilidade de ${item.title}`}
                  checked={item.visible}
                  disabled={busy}
                  onCheckedChange={() => toggleM.mutate(item)}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Editar ${item.title}`}
                  onClick={() => setDraft(draftOf(item))}
                >
                  <Pencil />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remover ${item.title}`}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Remover "${item.title}"? Esta ação não pode ser desfeita.`))
                      delM.mutate(item.id);
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="p-4 text-sm text-muted-foreground">Nenhum ativo encontrado.</li>
            )}
          </ol>
        </div>
      )}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Editar ativo" : "Novo ativo"}</DialogTitle>
          </DialogHeader>
          {draft && (
            <BmForm draft={draft} setDraft={setDraft} onSubmit={() => saveM.mutate(draft)} />
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
            <Button type="submit" form="bm-form" disabled={saveM.isPending}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminSection>
  );
}

function BmForm({
  draft,
  setDraft,
  onSubmit,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  onSubmit: () => void;
}) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });
  const setD = (patch: Partial<BmDetails>) => set("details", { ...draft.details, ...patch });
  const d = draft.details;
  const pct = discountPercent(toCents(draft.price), toCents(draft.promo));
  const preview = {
    year: draft.year ? Number(draft.year) : null,
    verified: draft.verified,
    details: d,
    asset_type: draft.asset_type,
  };
  return (
    <form
      id="bm-form"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <F label="Categoria">
          <select
            className={sel}
            value={draft.asset_type}
            onChange={(e) => set("asset_type", e.target.value)}
          >
            {BM_ASSET_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </F>
        <F label="Status">
          <select
            className={sel}
            value={draft.status}
            onChange={(e) => set("status", e.target.value as BmStatus)}
          >
            {Object.entries(BM_STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </F>
        <F label="Tier">
          <select className={sel} value={draft.tier} onChange={(e) => set("tier", e.target.value)}>
            <option value="">—</option>
            {[1, 2, 3, 4, 5].map((t) => (
              <option key={t} value={t}>
                Tier {t}
              </option>
            ))}
          </select>
        </F>
      </div>
      <fieldset className="rounded-md border border-border p-3">
        <legend className="px-1 text-xs font-semibold">Tipo de venda</legend>
        <p className="mb-2 text-xs text-muted-foreground">
          Escolha como o cliente poderá comprar este produto.
        </p>
        <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
          {(
            [
              [
                "ready_delivery",
                "Pronta entrega",
                "Permite checkout no site, carrinho e atendimento pelo WhatsApp.",
              ],
              [
                "whatsapp_only",
                "Somente pelo WhatsApp",
                "Direciona a compra para o suporte; não permite carrinho ou checkout.",
              ],
            ] as const
          ).map(([v, l, h]) => (
            <label
              key={v}
              className={`flex cursor-pointer gap-2 rounded-md border p-3 text-sm ${draft.sale_mode === v ? "border-brand bg-accent/40" : "border-border"}`}
            >
              <input
                type="radio"
                name="sale_mode"
                required
                value={v}
                checked={draft.sale_mode === v}
                onChange={() => set("sale_mode", v)}
                className="mt-1 accent-primary"
              />
              <span>
                <span className="block font-semibold">{l}</span>
                <span className="text-xs text-muted-foreground">{h}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <F label="Título">
        <div className="flex gap-2">
          <Input
            required
            maxLength={200}
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
          />
          <Button type="button" variant="outline" onClick={() => set("title", autoTitle(preview))}>
            <Wand2 />
            Gerar
          </Button>
        </div>
      </F>
      <div className="grid gap-3 sm:grid-cols-4">
        <F label="Ano">
          <Input
            inputMode="numeric"
            value={draft.year}
            onChange={(e) => set("year", e.target.value.replace(/\D/g, "").slice(0, 4))}
          />
        </F>
        <F label="Link (slug)">
          <Input
            value={draft.slug}
            placeholder="automático"
            onChange={(e) => set("slug", e.target.value)}
          />
        </F>
        <F label="Ordem">
          <Input
            inputMode="numeric"
            value={draft.sort_order}
            onChange={(e) => set("sort_order", e.target.value)}
          />
        </F>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <Switch checked={draft.verified} onCheckedChange={(v) => set("verified", v)} />
          Verificada
        </label>
      </div>
      <fieldset className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-4">
        <legend className="px-1 text-xs font-semibold">Preço e promoção</legend>
        <F label="Preço (R$)">
          <Input
            inputMode="decimal"
            value={draft.price}
            onChange={(e) => set("price", e.target.value)}
          />
        </F>
        <F label="Promocional (R$)">
          <Input
            inputMode="decimal"
            value={draft.promo}
            onChange={(e) => set("promo", e.target.value)}
          />
        </F>
        <F label="Promoção termina">
          <Input
            type="datetime-local"
            value={draft.promo_ends_at}
            onChange={(e) => set("promo_ends_at", e.target.value)}
          />
        </F>
        <div className="flex flex-col justify-end gap-2 pb-1 text-sm">
          {pct !== null ? (
            <Badge className="w-fit bg-destructive text-destructive-foreground">-{pct}%</Badge>
          ) : (
            <span className="text-xs text-muted-foreground">Sem desconto</span>
          )}
          <label className="flex items-center gap-2">
            <Switch checked={draft.offer_of_day} onCheckedChange={(v) => set("offer_of_day", v)} />
            Oferta do Dia
          </label>
        </div>
      </fieldset>

      {draft.asset_type === "meta_ads" ? (
        <MetaFields d={d} setD={setD} />
      ) : draft.asset_type === "google_ads" ? (
        <fieldset className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-4">
          <legend className="px-1 text-xs font-semibold">Conta Google Ads</legend>
          <F label="Gasto total (R$)">
            <Input
              inputMode="decimal"
              value={d.total_spend ?? ""}
              onChange={(e) => setD({ total_spend: toNum(e.target.value) })}
            />
          </F>
          <F label="Saldo (R$)">
            <Input
              inputMode="decimal"
              value={d.balance ?? ""}
              onChange={(e) => setD({ balance: toNum(e.target.value) })}
            />
          </F>
          <F label="Ciclo">
            <Input
              placeholder="Ex.: 2K"
              value={d.cycle ?? ""}
              onChange={(e) => setD({ cycle: e.target.value })}
            />
          </F>
          <F label="Nicho">
            <Input
              placeholder="Ex.: Clínica"
              value={d.niche ?? ""}
              onChange={(e) => setD({ niche: e.target.value })}
            />
          </F>
        </fieldset>
      ) : (
        <AttrFields d={d} setD={setD} />
      )}

      <F label="Descrição manual">
        <Textarea
          rows={6}
          maxLength={6000}
          value={draft.info}
          onChange={(e) => set("info", e.target.value)}
        />
      </F>
      {draft.asset_type === "meta_ads" && (
        <div>
          <p className="mb-1 text-xs font-semibold">
            Descrição gerada automaticamente (somente leitura)
          </p>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background-secondary p-3 font-sans text-xs">
            {generateMetaDescription(preview)}
          </pre>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={draft.visible} onCheckedChange={(v) => set("visible", v)} /> Visível para
        clientes
      </label>
    </form>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function YN({
  label,
  value,
  onChange,
}: {
  label: string;
  value?: boolean | undefined;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <Switch checked={Boolean(value)} onCheckedChange={onChange} />
      {label}
    </label>
  );
}

function MetaFields({ d, setD }: { d: BmDetails; setD: (p: Partial<BmDetails>) => void }) {
  const accounts = d.accounts ?? [];
  const setAcc = (i: number, patch: Partial<BmAdAccount>) =>
    setD({ accounts: accounts.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const add = (created: boolean) => {
    if (accounts.length >= 2500) {
      toast.error("Limite de 2500 contas.");
      return;
    }
    setD({
      accounts: [
        ...accounts,
        { code: `CA${String(accounts.length + 1).padStart(2, "0")}`, created, active: true },
      ],
    });
  };
  return (
    <fieldset className="space-y-3 rounded-md border border-border p-3">
      <legend className="px-1 text-xs font-semibold">BM Meta Ads</legend>
      <div className="grid gap-3 sm:grid-cols-4">
        <F label="Moeda de origem">
          <Input
            placeholder="BRL, USD, EUR"
            value={d.currency ?? ""}
            onChange={(e) => setD({ currency: e.target.value.toUpperCase().slice(0, 8) })}
          />
        </F>
        <F label="País / bandeira">
          <Input
            placeholder="Ex.: 🇧🇷 Brasil"
            value={d.country ?? ""}
            onChange={(e) => setD({ country: e.target.value })}
          />
        </F>
        <div className="col-span-2 grid grid-cols-2 gap-2 pt-5">
          <YN label="Rodou White" value={d.ran_white} onChange={(v) => setD({ ran_white: v })} />
          <YN
            label="BM sem restrições"
            value={d.no_restrictions}
            onChange={(v) => setD({ no_restrictions: v })}
          />
          <YN label="Dívidas na BM" value={d.has_debt} onChange={(v) => setD({ has_debt: v })} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-semibold">Contas de anúncio ({accounts.length})</p>
        <Button type="button" size="sm" variant="outline" onClick={() => add(true)}>
          <Plus />
          Conta criada
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => add(false)}>
          <Plus />
          Slot reservado
        </Button>
      </div>
      <ol className="max-h-[50vh] space-y-2 overflow-y-auto">
        {accounts.map((a, i) => (
          <li key={i} className="rounded-md border border-border bg-background-secondary p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="h-8 w-24"
                value={a.code}
                onChange={(e) => setAcc(i, { code: e.target.value })}
                aria-label="Código"
              />
              <YN label="Criada" value={a.created} onChange={(v) => setAcc(i, { created: v })} />
              {a.created && (
                <YN
                  label="Ativa"
                  value={a.active !== false}
                  onChange={(v) => setAcc(i, { active: v })}
                />
              )}
              {a.created && (
                <YN
                  label="Verificada ✅"
                  value={a.verified}
                  onChange={(v) => setAcc(i, { verified: v })}
                />
              )}
              <div className="ml-auto flex gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Duplicar conta"
                  onClick={() =>
                    setD({
                      accounts: [
                        ...accounts.slice(0, i + 1),
                        { ...a, code: `CA${String(accounts.length + 1).padStart(2, "0")}` },
                        ...accounts.slice(i + 1),
                      ],
                    })
                  }
                >
                  <Copy />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Remover conta"
                  onClick={() => setD({ accounts: accounts.filter((_, j) => j !== i) })}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
            {!a.created ? (
              <p className="mt-2 text-xs text-muted-foreground">
                SLOT DISPONÍVEL PARA CRIAÇÃO // CONTA NÃO CRIADA
              </p>
            ) : (
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <F label="Gastos (moeda origem)">
                  <Input
                    inputMode="decimal"
                    value={a.spend_origin ?? ""}
                    onChange={(e) => setAcc(i, { spend_origin: toNum(e.target.value) })}
                  />
                </F>
                <F label="Gastos (R$)">
                  <Input
                    inputMode="decimal"
                    value={a.spend_brl ?? ""}
                    onChange={(e) => setAcc(i, { spend_brl: toNum(e.target.value) })}
                  />
                </F>
                <F label="Gastos recentes (data)">
                  <Input
                    value={a.recent_spend_date ?? ""}
                    onChange={(e) => setAcc(i, { recent_spend_date: e.target.value })}
                  />
                </F>
                <F label="Limite Meta">
                  <div className="flex items-center gap-2">
                    <Input
                      inputMode="decimal"
                      disabled={a.unlimited}
                      value={a.limit ?? ""}
                      onChange={(e) => setAcc(i, { limit: toNum(e.target.value) })}
                    />
                    <YN
                      label="Ilim."
                      value={a.unlimited}
                      onChange={(v) => setAcc(i, { unlimited: v })}
                    />
                  </div>
                </F>
                <F label="Ciclo">
                  <Input
                    value={a.cycle ?? ""}
                    onChange={(e) => setAcc(i, { cycle: e.target.value })}
                  />
                </F>
                <F label="Fundo">
                  <select
                    className={sel}
                    value={a.funding ?? ""}
                    onChange={(e) =>
                      setAcc(i, { funding: e.target.value as NonNullable<BmAdAccount["funding"]> })
                    }
                  >
                    <option value="">—</option>
                    <option value="prepaid">Pré-pago</option>
                    <option value="card">Cartão</option>
                    <option value="none">Sem fundo</option>
                  </select>
                </F>
                <F label="Dívida">
                  <Input
                    inputMode="decimal"
                    value={a.debt ?? ""}
                    onChange={(e) => setAcc(i, { debt: toNum(e.target.value) })}
                  />
                </F>
                <F label="Saldo disponível">
                  <Input
                    inputMode="decimal"
                    value={a.balance ?? ""}
                    onChange={(e) => setAcc(i, { balance: toNum(e.target.value) })}
                  />
                </F>
                <div className="col-span-full flex flex-wrap gap-3">
                  <YN
                    label="Linha de crédito"
                    value={a.credit_line}
                    onChange={(v) => setAcc(i, { credit_line: v })}
                  />
                  <YN
                    label="Trava limite"
                    value={a.limit_lock}
                    onChange={(v) => setAcc(i, { limit_lock: v })}
                  />
                  <YN
                    label="Cobrança recente"
                    value={a.recent_charge}
                    onChange={(v) => setAcc(i, { recent_charge: v })}
                  />
                  <YN
                    label="Isenta 12%"
                    value={a.tax_exempt}
                    onChange={(v) => setAcc(i, { tax_exempt: v })}
                  />
                </div>
                <div className="col-span-full">
                  <Input
                    placeholder="Observações"
                    value={a.notes ?? ""}
                    onChange={(e) => setAcc(i, { notes: e.target.value })}
                  />
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
    </fieldset>
  );
}

function AttrFields({ d, setD }: { d: BmDetails; setD: (p: Partial<BmDetails>) => void }) {
  const attrs = d.attributes ?? [];
  const setA = (i: number, patch: Partial<{ label: string; value: string }>) =>
    setD({ attributes: attrs.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  return (
    <fieldset className="space-y-2 rounded-md border border-border p-3">
      <legend className="px-1 text-xs font-semibold">Especificações</legend>
      {attrs.map((a, i) => (
        <div key={i} className="flex gap-2">
          <Input
            placeholder="Rótulo"
            value={a.label}
            onChange={(e) => setA(i, { label: e.target.value })}
          />
          <Input
            placeholder="Valor"
            value={a.value}
            onChange={(e) => setA(i, { value: e.target.value })}
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Remover"
            onClick={() => setD({ attributes: attrs.filter((_, j) => j !== i) })}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setD({ attributes: [...attrs, { label: "", value: "" }] })}
      >
        <Plus />
        Adicionar atributo
      </Button>
    </fieldset>
  );
}
