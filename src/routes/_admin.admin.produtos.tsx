import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorState } from "@/components/query-state";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import {
  Archive,
  Copy,
  Eye,
  EyeOff,
  ListOrdered,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CategoriesPanel } from "@/components/admin-categories-panel";
import { toast } from "sonner";
import { AdminSection } from "@/components/admin-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { setProductArchived } from "@/lib/admin-modules.functions";
import {
  bulkDeleteProducts,
  bulkProductAction,
  listCatalogPage,
  previewBulkDelete,
  saveProductFull,
} from "@/lib/admin-catalog.functions";
import { duplicateProduct } from "@/lib/admin-records.functions";
import { payCheckoutWallet } from "@/lib/wallet-checkout.functions";
import { useNavigate } from "@tanstack/react-router";
import { ProductDetailsPreviewEditor } from "@/components/product-details-preview-editor";
import {
  cleanDetails,
  emptyDetails,
  parseProductDetails,
  type ProductDetails,
} from "@/lib/product-details-preview";
import { readPartnership, readStorefrontMeta } from "@/lib/product-attributes";
import { PRODUCT_TOPS, readProductTop, type ProductTop } from "@/lib/product-tops";
import { tabSearch } from "@/lib/admin-tabs";
import { STOREFRONT_QUERY_KEY } from "@/lib/storefront";
import { getDeliveryFormat, saveDeliveryFormat } from "@/lib/delivery-format.functions";
import { ImageUpload } from "@/components/admin-image-upload";
import { ProductStock } from "@/components/admin-product-stock";
import {
  ProductFormatFields,
  emptyFormatDraft,
  formatDraftValid,
  type FormatDraft,
} from "@/components/admin-delivery-format";
import { getClonezinProduct } from "@/lib/clonezin.functions";
import { clonezinCatalogDraft } from "@/lib/clonezin";

export const Route = createFileRoute("/_admin/admin/produtos")({
  head: () => ({
    meta: [
      { title: "Produtos | Admin Franco" },
      { name: "description", content: "Administração do catálogo." },
      { property: "og:title", content: "Produtos | Admin Franco" },
      { property: "og:description", content: "Administração do catálogo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: (
    s: Record<string, unknown>,
  ): { tab?: string | undefined; editar?: number | undefined } => ({
    ...tabSearch(s),
    // Atalho antigo (Controle interno → Formato) abre direto a edição do produto.
    editar:
      typeof s["editar"] === "number" && Number.isInteger(s["editar"]) && s["editar"] > 0
        ? (s["editar"] as number)
        : undefined,
  }),
  component: ProductsPage,
});

type FormState = {
  id?: number;
  name: string;
  description: string;
  category: string;
  platform: string;
  sku: string;
  tags: string;
  gallery: string;
  price: string;
  cost: string;
  compareAt: string;
  promoPrice: string;
  promoStarts: string;
  promoEnds: string;
  stock: string;
  points: string;
  active: boolean;
  visible: boolean;
  categoryId: string;
  environment: "production" | "sandbox";
  badge: string;
  features: string;
  rank: string;
  top?: ProductTop | null | undefined;
  details: ProductDetails;
  sourceType: "own" | "supplier" | "api";
  deliveryType: "manual" | "digital_stock" | "api";
  format: FormatDraft;
};

const empty: FormState = {
  name: "",
  description: "",
  category: "",
  platform: "",
  sku: "",
  tags: "",
  gallery: "",
  price: "0",
  cost: "",
  compareAt: "",
  promoPrice: "",
  promoStarts: "",
  promoEnds: "",
  stock: "0",
  points: "0",
  active: true,
  visible: true,
  categoryId: "",
  environment: "production",
  badge: "",
  features: "",
  rank: "",
  sourceType: "own",
  deliveryType: "digital_stock",
  details: emptyDetails,
  format: emptyFormatDraft,
};
const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const cents = (value: string) => (value === "" ? null : Math.round(Number(value) * 100));
const iso = (value: string) => (value === "" ? null : new Date(value).toISOString());
const PAGE_SIZE = 20;

type ProductRow = Record<string, unknown> & {
  id: number;
  name: string;
  category: string;
  platform: string;
  price_cents: number;
  stock: number;
  points_per_unit: number;
  active: boolean;
  visible: boolean;
  archived_at: string | null;
  category_id: string | null;
};
type DeleteItem = {
  id: number;
  name: string;
  stock: number;
  status: "clean" | "dependents" | "history" | "archive_only";
  reasons: string[];
  cascades: string[];
  dependents: string[];
};
type DeleteResult = {
  id: number;
  name: string;
  outcome:
    | "deleted"
    | "deleted_with_dependents"
    | "deleted_with_history"
    | "needs_dependents_confirm"
    | "needs_history_confirm"
    | "archive_only"
    | "error";
  detail: string;
};

function ProductsPage() {
  const fetchCatalog = useServerFn(listCatalogPage);
  const persist = useServerFn(saveProductFull);
  const fetchClonezin = useServerFn(getClonezinProduct);
  const archive = useServerFn(setProductArchived);
  const bulk = useServerFn(bulkProductAction);
  const previewDelete = useServerFn(previewBulkDelete);
  const runDelete = useServerFn(bulkDeleteProducts);
  const copyProduct = useServerFn(duplicateProduct);
  const queryClient = useQueryClient();
  const { tab } = Route.useSearch();
  const navigateTab = Route.useNavigate();

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive" | "archived" | "low_stock">(
    "all",
  );
  const [visibility, setVisibility] = useState<"all" | "visible" | "hidden">("all");
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [confirm, setConfirm] = useState<null | "show" | "hide">(null);
  const [sort, setSort] = useState<"recent" | "name" | "price_asc" | "price_desc" | "stock">(
    "recent",
  );
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [open, setOpen] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [form, setForm] = useState<FormState>(empty);

  const clonezinDraft = useMutation({
    mutationFn: () => fetchClonezin(),
    onSuccess: (product) => {
      const draft = clonezinCatalogDraft(product.name);
      setForm({
        ...empty,
        ...draft,
        price: String(draft.priceCents / 100),
        stock: "0",
        tags: "Clonezin",
      });
      setFormatStatus(null);
      setOpen(true);
      toast.success(
        `Clonezin consultado: ${product.available} unidades no fornecedor. Cadastro oculto, sem compra automática.`,
      );
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-catalog-page", search, category, status, visibility, sort, page, pageSize],
    queryFn: () =>
      fetchCatalog({ data: { search, category, status, visibility, sort, page, pageSize } }),
  });

  // Toda mudança no Admin também descarta o catálogo público em memória, para a loja não mostrar dados antigos.
  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-catalog-page"] }),
      queryClient.invalidateQueries({ queryKey: STOREFRONT_QUERY_KEY }),
    ]);
  const resetFilters = (fn: () => void) => {
    fn();
    setPage(1);
    setSelected([]);
  };

  const saveFormat = useServerFn(saveDeliveryFormat);
  const save = useMutation({
    mutationFn: async () => {
      const r = await persist({
        data: {
          id: form.id,
          name: form.name.trim(),
          description: form.description.trim(),
          category: form.category.trim(),
          categoryId: form.categoryId || null,
          visible: form.environment === "sandbox" ? false : form.visible,
          environment: form.environment,
          platform: form.platform.trim(),
          sku: form.sku.trim() || null,
          tags: form.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          gallery: form.gallery
            .split("\n")
            .map((t) => t.trim())
            .filter(Boolean),
          priceCents: Math.round(Number(form.price) * 100) || 0,
          costCents: cents(form.cost),
          compareAtCents: cents(form.compareAt),
          promoPriceCents: cents(form.promoPrice),
          promoStartsAt: iso(form.promoStarts),
          promoEndsAt: iso(form.promoEnds),
          stock: Number(form.stock) || 0,
          pointsPerUnit: Number(form.points) || 0,
          active: form.active,
          sourceType: form.sourceType,
          deliveryType: form.deliveryType,
          storefront: {
            tag: form.badge.trim(),
            list: form.features
              .split("\n")
              .map((t) => t.trim())
              .filter(Boolean),
            rank: form.rank.trim() === "" ? null : Math.max(0, Math.round(Number(form.rank)) || 0),
            top: form.top,
            details: cleanDetails(form.details),
          },
        },
      });
      return r;
    },
    onSuccess: (r) => {
      void invalidate();
      // Produto novo: a janela continua aberta para, se quiser, já subir o estoque no bloco Estoque.
      if (form.id == null && r?.id) {
        setForm({ ...form, id: r.id });
        toast.success("Produto cadastrado. Se quiser, já suba o estoque logo abaixo.");
        return;
      }
      toast.success(form.id ? "Produto atualizado." : "Produto cadastrado.");
      setOpen(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const toggleArchive = useMutation({
    mutationFn: (input: { id: number; archived: boolean }) => archive({ data: input }),
    onSuccess: () => {
      toast.success("Catálogo atualizado.");
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const duplicate = useMutation({
    mutationFn: (id: number) => copyProduct({ data: { id } }),
    onSuccess: () => {
      toast.success("Cópia criada como inativa.");
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const destroy = useMutation({
    // A exclusão unitária passa pelo mesmo diálogo de prévia da exclusão em conjunto.
    mutationFn: (id: number) => previewDelete({ data: { ids: [id] } }),
    onSuccess: (r) => {
      setDeleteItems(r.items as DeleteItem[]);
      setDeleteResults(null);
      setRemoveDependents(false);
      setConfirmHistory(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const toggleVisible = useMutation({
    mutationFn: (input: { id: number; visible: boolean }) =>
      bulk({ data: { ids: [input.id], action: input.visible ? "show" : "hide" } }),
    onSuccess: (_r, input) => {
      toast.success(
        input.visible ? "Produto visível para clientes." : "Produto oculto para clientes.",
      );
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const bulkRun = useMutation({
    mutationFn: (action: "archive" | "unarchive" | "activate" | "deactivate" | "show" | "hide") =>
      bulk({ data: { ids: selected, action } }),
    onSuccess: (result, action) => {
      const ids = [...selected];
      const undo = action === "show" ? "hide" : action === "hide" ? "show" : null;
      toast.success(
        `${result.count} produto(s) atualizados.`,
        undo
          ? {
              action: {
                label: "Desfazer",
                onClick: () => {
                  void bulk({ data: { ids, action: undo } }).then(() => {
                    toast.success("Alteração desfeita.");
                    void invalidate();
                  });
                },
              },
            }
          : undefined,
      );
      setSelected([]);
      setConfirm(null);
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const [deleteItems, setDeleteItems] = useState<null | DeleteItem[]>(null);
  const [deleteResults, setDeleteResults] = useState<null | DeleteResult[]>(null);
  const [removeDependents, setRemoveDependents] = useState(false);
  const [confirmHistory, setConfirmHistory] = useState(false);
  const openDelete = useMutation({
    mutationFn: () => previewDelete({ data: { ids: selected } }),
    onSuccess: (r) => {
      setDeleteItems(r.items as DeleteItem[]);
      setDeleteResults(null);
      setRemoveDependents(false);
      setConfirmHistory(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const bulkDelete = useMutation({
    mutationFn: () =>
      runDelete({
        data: {
          ids: (deleteItems ?? []).map((i) => i.id),
          removeDependents,
          confirmHistory,
          reason: "Exclusão pelo Admin",
        },
      }),
    onSuccess: (r) => {
      setDeleteResults(r.results as DeleteResult[]);
      if (
        (r.results as DeleteResult[]).some(
          (x) =>
            x.outcome === "deleted" ||
            x.outcome === "deleted_with_dependents" ||
            x.outcome === "deleted_with_history",
        )
      ) {
        setSelected([]);
        void invalidate();
      }
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const archiveBlocked = useMutation({
    mutationFn: (ids: number[]) =>
      bulk({
        data: {
          ids,
          action: "archive",
          reason: "Arquivado no lugar da exclusão (histórico preservado)",
        },
      }),
    onSuccess: () => {
      toast.success("Produtos arquivados — histórico e acesso dos compradores preservados.");
      setDeleteItems(null);
      setDeleteResults(null);
      setSelected([]);
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const products = (data?.products ?? []) as ProductRow[];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const allSelected = products.length > 0 && products.every((p) => selected.includes(p.id));
  const str = (row: ProductRow, key: string) =>
    typeof row[key] === "string" ? (row[key] as string) : "";
  const num = (row: ProductRow, key: string) =>
    typeof row[key] === "number" ? (row[key] as number) : null;
  const list = (row: ProductRow, key: string) =>
    Array.isArray(row[key]) ? (row[key] as string[]) : [];

  const getFormat = useServerFn(getDeliveryFormat);
  const [formatStatus, setFormatStatus] = useState<{
    version: number | null;
    confirmed: boolean;
  } | null>(null);

  const formatSave = useMutation({
    mutationFn: async () => {
      if (form.id == null) throw new Error("Selecione um produto cadastrado.");
      if (!formatDraftValid(form.format))
        throw new Error("Preencha o nome de todos os campos do formato.");
      return saveFormat({
        data: {
          productId: form.id,
          separator: form.format.separator,
          unitSeparator: form.format.unitSeparator.trim() || null,
          unitType: form.format.unitType.trim() || null,
          fields: form.format.fields,
          confirmed: form.format.confirmed,
        },
      });
    },
    onSuccess: () => {
      toast.success("Formato de entrega salvo.");
      setFormatOpen(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  async function editProduct(product: ProductRow, onlyFormat = false) {
    setFormatStatus(null);
    setForm({
      id: product.id,
      name: product.name,
      description: str(product, "description"),
      category: product.category,
      platform: product.platform,
      sku: str(product, "sku"),
      tags: list(product, "tags").join(", "),
      gallery: list(product, "gallery").join("\n"),
      price: String(product.price_cents / 100),
      cost:
        num(product, "cost_cents") == null ? "" : String((num(product, "cost_cents") ?? 0) / 100),
      compareAt:
        num(product, "compare_at_cents") == null
          ? ""
          : String((num(product, "compare_at_cents") ?? 0) / 100),
      promoPrice:
        num(product, "promo_price_cents") == null
          ? ""
          : String((num(product, "promo_price_cents") ?? 0) / 100),
      promoStarts: str(product, "promo_starts_at").slice(0, 16),
      promoEnds: str(product, "promo_ends_at").slice(0, 16),
      stock: String(product.stock),
      points: String(product.points_per_unit),
      active: product.active,
      visible: product.visible !== false,
      categoryId: product.category_id ?? "",
      environment: product["is_sandbox"] === true ? "sandbox" : "production",
      sourceType: (str(product, "source_type") as FormState["sourceType"]) || "own",
      deliveryType: (str(product, "delivery_type") as FormState["deliveryType"]) || "manual",
      format: emptyFormatDraft,
      ...(() => {
        const m = readStorefrontMeta(product["attributes"]);
        return {
          badge: m.tag,
          features: m.list.join("\n"),
          rank: m.rank == null ? "" : String(m.rank),
          top: m.top,
          details: parseProductDetails(product["attributes"]),
        };
      })(),
    });
    setOpen(!onlyFormat);
    setFormatOpen(onlyFormat);
    // Consulta o formato sem incluí-lo no salvamento do catálogo.
    try {
      const d = await getFormat({ data: { productId: product.id } });
      if (d) {
        setFormatStatus({ version: d.version ?? null, confirmed: d.confirmed });
        setForm((f) =>
          f.id === product.id
            ? {
                ...f,
                format: {
                  unitType: d.unitType ?? "",
                  separator: d.separator,
                  unitSeparator: d.unitSeparator ?? "",
                  fields: d.fields.map((x) => ({
                    label: x.label,
                    protected: x.protected !== false,
                    required: x.required !== false,
                    kind: x.kind === "link" ? ("link" as const) : ("text" as const),
                  })),
                  confirmed: d.confirmed,
                  sample: "",
                },
              }
            : f,
        );
      }
    } catch {
      /* status do formato é informativo; o formulário continua utilizável */
    }
  }

  // Atalho antigo (?editar=<id>, vindo do Controle interno): abre a edição do produto direto.
  const { editar } = Route.useSearch();
  useEffect(() => {
    if (editar == null || isLoading) return;
    const p = products.find((x) => x.id === editar);
    if (p) {
      void editProduct(p);
      void navigateTab({ to: ".", search: { tab: undefined, editar: undefined }, replace: true });
    } else if (search !== String(editar)) resetFilters(() => setSearch(String(editar)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editar, isLoading, products]);

  return (
    <AdminSection
      eyebrow="Catálogo"
      title="Produtos e categorias"
      description="Crie, edite e decida o que o cliente vê. “Visível para clientes” e “Disponível para compra” são controles separados, gravados com auditoria."
      icon={ShoppingBag}
    >
      <Tabs
        value={tab === "categorias" ? "categorias" : "produtos"}
        onValueChange={(v) =>
          void navigateTab({ to: ".", search: { tab: v === "produtos" ? undefined : v } })
        }
        className="mt-8"
      >
        <TabsList>
          <TabsTrigger value="produtos">Produtos</TabsTrigger>
          <TabsTrigger value="categorias">Categorias</TabsTrigger>
        </TabsList>
        <TabsContent value="categorias" className="mt-6">
          <CategoriesPanel />
        </TabsContent>
        <TabsContent value="produtos" className="mt-6">
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={search}
              onChange={(event) => resetFilters(() => setSearch(event.target.value))}
              placeholder="Buscar por ID, nome, SKU, plataforma ou categoria"
              className="max-w-sm"
            />
            {/* Estados distintos: carregando, erro e realmente sem categorias cadastradas. */}
            <select
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              value={category}
              disabled={isLoading || isError || (data?.categories ?? []).length === 0}
              onChange={(e) => resetFilters(() => setCategory(e.target.value))}
              aria-label="Categoria"
            >
              <option value="">
                {isLoading
                  ? "Carregando categorias…"
                  : isError
                    ? "Erro ao carregar categorias"
                    : (data?.categories ?? []).length === 0
                      ? "Nenhuma categoria cadastrada"
                      : "Todas as categorias"}
              </option>
              {(data?.categories ?? []).map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              value={status}
              onChange={(e) => resetFilters(() => setStatus(e.target.value as typeof status))}
              aria-label="Situação"
            >
              <option value="all">Todas as situações</option>
              <option value="active">Disponíveis</option>
              <option value="inactive">Indisponíveis</option>
              <option value="archived">Arquivados</option>
              <option value="low_stock">Estoque baixo</option>
            </select>
            <select
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              value={visibility}
              onChange={(e) =>
                resetFilters(() => setVisibility(e.target.value as typeof visibility))
              }
              aria-label="Visibilidade"
            >
              <option value="all">Visíveis e ocultos</option>
              <option value="visible">Só visíveis para clientes</option>
              <option value="hidden">Só ocultos para clientes</option>
            </select>
            <select
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              value={pageSize}
              onChange={(e) => resetFilters(() => setPageSize(Number(e.target.value)))}
              aria-label="Itens por página"
            >
              <option value={20}>20 por página</option>
              <option value={50}>50 por página</option>
              <option value={100}>100 por página</option>
            </select>
            <select
              className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              value={sort}
              onChange={(e) => resetFilters(() => setSort(e.target.value as typeof sort))}
              aria-label="Ordenação"
            >
              <option value="recent">Mais recentes</option>
              <option value="name">Nome</option>
              <option value="price_asc">Menor preço</option>
              <option value="price_desc">Maior preço</option>
              <option value="stock">Menor estoque</option>
            </select>
            <Button
              onClick={() => {
                setForm(empty);
                setFormatStatus(null);
                setOpen(true);
              }}
            >
              <Plus className="mr-2 size-4" />
              Cadastrar produto
            </Button>
            <span className="text-sm text-muted-foreground">{total} produto(s)</span>
          </div>

          {selected.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface p-3">
              <span className="text-sm font-medium">
                {allSelected && selected.length === products.length
                  ? `${selected.length} produtos desta página selecionados`
                  : `${selected.length} selecionado(s)`}
              </span>
              <Button size="sm" onClick={() => setConfirm("show")}>
                <Eye className="mr-1 size-4" />
                Exibir para clientes
              </Button>
              <Button size="sm" variant="outline" onClick={() => setConfirm("hide")}>
                <EyeOff className="mr-1 size-4" />
                Ocultar para clientes
              </Button>
              <Button size="sm" variant="outline" onClick={() => bulkRun.mutate("activate")}>
                Marcar disponível
              </Button>
              <Button size="sm" variant="outline" onClick={() => bulkRun.mutate("deactivate")}>
                Marcar indisponível
              </Button>
              <Button size="sm" variant="outline" onClick={() => bulkRun.mutate("archive")}>
                Arquivar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => bulkRun.mutate("unarchive")}>
                Restaurar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                Limpar seleção
              </Button>
              <span className="mx-1 h-6 w-px bg-border" aria-hidden />
              <Button
                size="sm"
                variant="destructive"
                disabled={openDelete.isPending}
                onClick={() => openDelete.mutate()}
              >
                <Trash2 className="mr-1 size-4" />
                Excluir selecionados
              </Button>
            </div>
          )}

          {isError && (
            <div className="mt-6">
              <QueryErrorState
                error={error}
                onRetry={() => void refetch()}
                retrying={isFetching}
                what="o catálogo"
              />
            </div>
          )}

          {isLoading ? (
            <Skeleton className="mt-6 h-96 w-full" />
          ) : (
            <div className="mt-6 overflow-x-auto rounded-lg border border-border bg-surface">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allSelected}
                        aria-label="Selecionar todos"
                        onCheckedChange={(v) => setSelected(v ? products.map((p) => p.id) : [])}
                      />
                    </TableHead>
                    <TableHead className="w-16">ID</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead>Top</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Preço</TableHead>
                    <TableHead>Estoque</TableHead>
                    <TableHead>Pontos</TableHead>
                    <TableHead>Visível para clientes</TableHead>
                    <TableHead>Compra</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((product) => {
                    const promo = num(product, "promo_price_cents");
                    const top = readStorefrontMeta(product["attributes"]).top;
                    return (
                      <TableRow key={product.id}>
                        <TableCell>
                          <Checkbox
                            checked={selected.includes(product.id)}
                            aria-label={`Selecionar ${product.name}`}
                            onCheckedChange={(v) =>
                              setSelected((prev) =>
                                v ? [...prev, product.id] : prev.filter((id) => id !== product.id),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                          #{product.id}
                        </TableCell>
                        <TableCell className="max-w-xs">
                          <p className="truncate font-medium">{product.name}</p>
                          {readPartnership(product["attributes"]) && (
                            <Badge
                              variant="outline"
                              className="mt-1 mr-1 border-success/50 text-success"
                            >
                              Sociedade
                            </Badge>
                          )}
                          {product["is_sandbox"] === true && (
                            <Badge
                              variant="outline"
                              className="mt-1 mr-1 border-primary/50 text-primary"
                            >
                              Sandbox
                            </Badge>
                          )}
                          {product.visible === false && (
                            <Badge
                              variant="outline"
                              className="mt-1 border-warning/50 text-warning"
                            >
                              Oculto para clientes
                            </Badge>
                          )}
                          <p className="truncate text-xs text-muted-foreground">
                            {str(product, "sku") || product.platform}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {top != null ? (
                            <Badge variant="outline" className="border-primary/50 text-primary">
                              Top {top}
                            </Badge>
                          ) : (
                            <span className="text-sm text-muted-foreground">Sem Top</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {product.category}
                        </TableCell>
                        <TableCell>
                          {promo != null ? (
                            <span>
                              <span className="text-muted-foreground line-through">
                                {brl(product.price_cents)}
                              </span>{" "}
                              <span className="font-medium">{brl(promo)}</span>
                            </span>
                          ) : (
                            brl(product.price_cents)
                          )}
                        </TableCell>
                        <TableCell>{product.stock}</TableCell>
                        <TableCell>{product.points_per_unit}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={product.visible !== false}
                              disabled={toggleVisible.isPending}
                              aria-label={`Visível para clientes: ${product.name}`}
                              onCheckedChange={(v) =>
                                toggleVisible.mutate({ id: product.id, visible: v })
                              }
                            />
                            <span className="text-xs text-muted-foreground">
                              {product.visible !== false ? "Visível" : "Oculto"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          {product.archived_at ? (
                            <Badge variant="outline">Arquivado</Badge>
                          ) : product.active ? (
                            <Badge>Disponível</Badge>
                          ) : (
                            <Badge variant="secondary">Indisponível</Badge>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="Editar"
                            onClick={() => editProduct(product)}
                          >
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Formato de entrega: ${product.name}`}
                            title="Formato de entrega"
                            onClick={() => editProduct(product, true)}
                          >
                            <ListOrdered className="size-4" />
                          </Button>
                          {product["is_sandbox"] === true && !product.archived_at && (
                            <SandboxBuyButton productId={product.id} productName={product.name} />
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="Duplicar"
                            onClick={() => duplicate.mutate(product.id)}
                          >
                            <Copy className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={product.archived_at ? "Restaurar" : "Arquivar"}
                            onClick={() =>
                              toggleArchive.mutate({
                                id: product.id,
                                archived: !product.archived_at,
                              })
                            }
                          >
                            {product.archived_at ? (
                              <RotateCcw className="size-4" />
                            ) : (
                              <Archive className="size-4" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="Excluir"
                            onClick={() => destroy.mutate(product.id)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {products.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={11}
                        className="py-10 text-center text-sm text-muted-foreground"
                      >
                        Nenhum produto encontrado com esses filtros.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Página {page} de {pages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  setPage(page - 1);
                  setSelected([]);
                }}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => {
                  setPage(page + 1);
                  setSelected([]);
                }}
              >
                Próxima
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog
        open={deleteItems !== null}
        onOpenChange={(v) => {
          if (!v) {
            setDeleteItems(null);
            setDeleteResults(null);
            setRemoveDependents(false);
            setConfirmHistory(false);
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {deleteResults
                ? "Resultado da exclusão"
                : `Excluir ${deleteItems?.length ?? 0} produto(s)?`}
            </DialogTitle>
          </DialogHeader>
          {deleteResults ? (
            <>
              <ul className="max-h-72 space-y-2 overflow-y-auto rounded-md border border-border p-3 text-sm">
                {deleteResults.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1">
                    <span className="font-medium">
                      <span className="font-mono text-xs text-muted-foreground">#{r.id}</span>{" "}
                      {r.name}
                    </span>
                    <span
                      className={
                        r.outcome === "error" || r.outcome === "archive_only"
                          ? "text-destructive"
                          : r.outcome === "needs_dependents_confirm" ||
                              r.outcome === "needs_history_confirm"
                            ? "text-warning"
                            : "text-muted-foreground"
                      }
                    >
                      {r.outcome === "deleted" ||
                      r.outcome === "deleted_with_dependents" ||
                      r.outcome === "deleted_with_history"
                        ? "✔ "
                        : "✖ "}
                      {r.detail}
                    </span>
                  </li>
                ))}
              </ul>
              <DialogFooter>
                <Button
                  onClick={() => {
                    setDeleteItems(null);
                    setDeleteResults(null);
                    setRemoveDependents(false);
                    setConfirmHistory(false);
                  }}
                >
                  Fechar
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-warning">
                Atenção: o preview usa os dados reais da loja — excluir ou arquivar vale
                imediatamente, mesmo sem publicar.
              </p>
              <ul className="max-h-72 space-y-2 overflow-y-auto rounded-md border border-border p-3 text-sm">
                {(deleteItems ?? []).map((i) => (
                  <li
                    key={i.id}
                    className="flex flex-col gap-1 border-b border-border pb-2 last:border-0 last:pb-0"
                  >
                    <span className="font-medium">
                      <span className="font-mono text-xs text-muted-foreground">#{i.id}</span>{" "}
                      {i.name}
                    </span>
                    {i.status === "clean" && (
                      <span className="text-muted-foreground">
                        Será excluído definitivamente.
                        {i.cascades.length > 0
                          ? ` Também serão removidos: ${i.cascades.join(", ")}.`
                          : ""}
                      </span>
                    )}
                    {i.status === "dependents" && (
                      <span className="text-warning">
                        Só pode ser excluído removendo junto: {i.dependents.join(", ")} (sem
                        histórico de reserva, venda ou entrega).
                        {i.cascades.length > 0 ? ` Também: ${i.cascades.join(", ")}.` : ""} Exige a
                        confirmação abaixo.
                      </span>
                    )}
                    {i.status === "history" && (
                      <span className="text-warning">
                        Tem histórico: {i.reasons.join("; ")}.
                        {i.dependents.length > 0
                          ? ` Sairão também: ${i.dependents.join(", ")}.`
                          : ""}{" "}
                        Os pedidos e o Financeiro continuam como estão e o comprador segue vendo o
                        que recebeu. Exige a confirmação abaixo.
                      </span>
                    )}
                    {i.status === "archive_only" && (
                      <span className="text-destructive">
                        Ainda não pode ser excluído: {i.reasons.join("; ")}. Aguarde concluir ou
                        cancelar, ou use Arquivar.
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {(deleteItems ?? []).some((i) => i.status === "dependents") && (
                <label className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                  <Checkbox
                    checked={removeDependents}
                    onCheckedChange={(v) => setRemoveDependents(v === true)}
                    aria-label="Confirmar remoção dos lotes e unidades sem histórico"
                  />
                  <span>
                    Confirmo a remoção definitiva dos lotes e unidades listados acima (somente os
                    sem histórico de reserva, venda ou entrega).
                  </span>
                </label>
              )}
              {(deleteItems ?? []).some((i) => i.status === "history") && (
                <label className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
                  <Checkbox
                    checked={confirmHistory}
                    onCheckedChange={(v) => setConfirmHistory(v === true)}
                    aria-label="Confirmar exclusão mesmo com histórico"
                  />
                  <span>
                    Entendo e quero apagar{" "}
                    {(deleteItems ?? []).filter((i) => i.status === "history").length} produto(s)
                    mesmo com histórico (lotes, unidades e reservas antigas saem junto).
                  </span>
                </label>
              )}
              <DialogFooter className="flex-col gap-2 sm:flex-row">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDeleteItems(null);
                    setDeleteResults(null);
                    setRemoveDependents(false);
                    setConfirmHistory(false);
                  }}
                >
                  Cancelar
                </Button>
                {(deleteItems ?? []).some((i) => i.status === "archive_only") && (
                  <Button
                    variant="outline"
                    disabled={archiveBlocked.isPending}
                    onClick={() =>
                      archiveBlocked.mutate(
                        (deleteItems ?? [])
                          .filter((i) => i.status === "archive_only")
                          .map((i) => i.id),
                      )
                    }
                  >
                    {archiveBlocked.isPending
                      ? "Arquivando..."
                      : `Arquivar ${(deleteItems ?? []).filter((i) => i.status === "archive_only").length} em andamento`}
                  </Button>
                )}
                <Button
                  variant="destructive"
                  disabled={
                    bulkDelete.isPending ||
                    (deleteItems ?? []).every((i) => i.status === "archive_only")
                  }
                  onClick={() => bulkDelete.mutate()}
                >
                  {bulkDelete.isPending
                    ? "Excluindo..."
                    : `Excluir ${(deleteItems ?? []).filter((i) => i.status !== "archive_only").length} produto(s)`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={confirm !== null} onOpenChange={(v) => !v && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === "show" ? "Exibir para clientes?" : "Ocultar para clientes?"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {selected.length} produto(s) selecionado(s) serão{" "}
            {confirm === "show" ? "exibidos" : "ocultados"} na Loja, busca, vitrines, página inicial
            e página do produto.{" "}
            {
              products.filter(
                (p) =>
                  selected.includes(p.id) &&
                  (confirm === "show" ? p.visible === false : p.visible !== false),
              ).length
            }{" "}
            mudarão de fato; os demais já estão nesse estado. Pedidos e dados existentes não são
            alterados, e você pode desfazer logo em seguida.
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancelar
            </Button>
            <Button disabled={bulkRun.isPending} onClick={() => confirm && bulkRun.mutate(confirm)}>
              {bulkRun.isPending ? "Aplicando..." : "Confirmar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar produto" : "Cadastrar produto"}</DialogTitle>
            {form.id != null && (
              <p className="text-xs text-muted-foreground">
                ID do produto: <span className="font-mono text-sm">#{form.id}</span> — use este
                número para localizar o item na busca do catálogo.
              </p>
            )}
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome">
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Plataforma (opcional)">
              <Input
                value={form.platform}
                onChange={(e) => setForm({ ...form, platform: e.target.value })}
              />
            </Field>
            <Field label="Categoria">
              <select
                className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                value={form.categoryId}
                onChange={(e) => {
                  const c = (data?.categories ?? []).find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    categoryId: e.target.value,
                    category: c ? c.slug : form.category,
                  });
                }}
              >
                <option value="">
                  {form.category ? `Sem vínculo (${form.category})` : "Escolha uma categoria"}
                </option>
                {(data?.categories ?? [])
                  .filter((c) => /^[0-9a-f-]{36}$/.test(c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.visible === false ? " (oculta)" : ""}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Valor (R$)">
              <Input
                type="number"
                step="0.01"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </Field>
            <Field label="Valor promocional (R$) — opcional">
              <Input
                type="number"
                step="0.01"
                value={form.promoPrice}
                onChange={(e) => setForm({ ...form, promoPrice: e.target.value })}
              />
            </Field>
            <Field label="Descrição" full>
              <Textarea
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </Field>
            <Field label="Imagens (a primeira é a capa)" full>
              <ImageUpload
                value={form.gallery
                  .split("\n")
                  .map((t) => t.trim())
                  .filter(Boolean)}
                onChange={(urls) => setForm({ ...form, gallery: urls.join("\n") })}
              />
            </Field>
            <details className="sm:col-span-2 border-t border-border pt-3">
              <summary className="cursor-pointer text-sm font-medium">
                Custo e período da promoção (opcional)
              </summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Custo (R$) — opcional">
                  <Input
                    type="number"
                    step="0.01"
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: e.target.value })}
                  />
                </Field>
                <Field label="Preço original (R$) — riscado na loja se for maior que o preço">
                  <Input
                    type="number"
                    step="0.01"
                    value={form.compareAt}
                    onChange={(e) => setForm({ ...form, compareAt: e.target.value })}
                  />
                </Field>
                <Field label="Promoção começa">
                  <Input
                    type="datetime-local"
                    value={form.promoStarts}
                    onChange={(e) => setForm({ ...form, promoStarts: e.target.value })}
                  />
                </Field>
                <Field label="Promoção termina">
                  <Input
                    type="datetime-local"
                    value={form.promoEnds}
                    onChange={(e) => setForm({ ...form, promoEnds: e.target.value })}
                  />
                </Field>
              </div>
            </details>
            <details className="sm:col-span-2 border-t border-border pt-3">
              <summary className="cursor-pointer text-sm font-medium">
                Detalhes da vitrine (opcional)
              </summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="SKU (opcional)">
                  <Input
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  />
                </Field>
                <Field label="Pontos por unidade">
                  <Input
                    type="number"
                    value={form.points}
                    onChange={(e) => setForm({ ...form, points: e.target.value })}
                  />
                </Field>
                <Field label="Etiquetas (separadas por vírgula)" full>
                  <Input
                    value={form.tags}
                    onChange={(e) => setForm({ ...form, tags: e.target.value })}
                  />
                </Field>
                <Field label="Selo na vitrine (vazio = mostra a plataforma)">
                  <Input
                    maxLength={40}
                    placeholder="Ex.: Pronta entrega"
                    value={form.badge}
                    onChange={(e) => setForm({ ...form, badge: e.target.value })}
                  />
                </Field>
                <Field label="Ordem de destaque (maior aparece antes; vazio = 0)">
                  <Input
                    type="number"
                    min={0}
                    max={100000}
                    value={form.rank}
                    onChange={(e) => setForm({ ...form, rank: e.target.value })}
                  />
                </Field>
                <Field label="Top do produto" full>
                  <Select
                    value={form.top == null ? "none" : String(form.top)}
                    onValueChange={(value) =>
                      setForm({ ...form, top: readProductTop(Number(value)) })
                    }
                  >
                    <SelectTrigger aria-label="Top do produto">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem Top</SelectItem>
                      {PRODUCT_TOPS.map((top) => (
                        <SelectItem key={top} value={String(top)}>
                          Top {top}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field
                  label="Características públicas (uma por linha, até 12; vazio = tiradas da descrição)"
                  full
                >
                  <Textarea
                    rows={4}
                    value={form.features}
                    onChange={(e) => setForm({ ...form, features: e.target.value })}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <ProductDetailsPreviewEditor
                    productId={form.id ?? "novo"}
                    value={form.details}
                    onChange={(details) => setForm({ ...form, details })}
                  />
                </div>
              </div>
            </details>
            <details className="sm:col-span-2 border-t border-border pt-3">
              <summary className="cursor-pointer text-sm font-medium">
                Configurações do produto
              </summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Origem">
                  <select
                    className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                    value={form.sourceType}
                    onChange={(e) =>
                      setForm({ ...form, sourceType: e.target.value as FormState["sourceType"] })
                    }
                  >
                    <option value="own">Própria</option>
                    <option value="supplier">Fornecedor</option>
                    <option value="api">API</option>
                  </select>
                </Field>
                <div className="space-y-1 rounded-md border border-border p-3">
                  <Label htmlFor="product-environment">Ambiente do produto</Label>
                  <select
                    id="product-environment"
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-60"
                    value={form.environment}
                    disabled={!!form.id}
                    onChange={(e) => {
                      const env = e.target.value as "production" | "sandbox";
                      setForm({
                        ...form,
                        environment: env,
                        visible: env === "sandbox" ? false : form.visible,
                        sourceType: env === "sandbox" ? "own" : form.sourceType,
                      });
                    }}
                  >
                    <option value="production">Produção (vendas reais)</option>
                    <option value="sandbox">Sandbox (teste, oculto da loja)</option>
                  </select>
                  <p className="text-xs text-muted-foreground">
                    {form.id
                      ? "O ambiente é definido na criação e não pode ser alterado depois."
                      : form.environment === "sandbox"
                        ? "Produto de teste: fica oculto da loja, só aceita lotes Sandbox e nunca é vendido de verdade."
                        : "Produto real: aceita só lotes de Produção."}
                  </p>
                </div>
                <div className="flex items-center gap-3 rounded-md border border-border p-3">
                  <Switch
                    checked={form.environment === "sandbox" ? false : form.visible}
                    disabled={form.environment === "sandbox"}
                    onCheckedChange={(v) => setForm({ ...form, visible: v })}
                    id="product-visible"
                  />
                  <Label htmlFor="product-visible">
                    {form.environment === "sandbox"
                      ? "Oculto para clientes (produto sandbox)"
                      : "Visível para clientes"}
                  </Label>
                </div>
                <div className="flex items-center gap-3 rounded-md border border-border p-3">
                  <Switch
                    checked={form.active}
                    onCheckedChange={(v) => setForm({ ...form, active: v })}
                    id="product-active"
                  />
                  <Label htmlFor="product-active">Disponível para compra</Label>
                </div>
              </div>
            </details>
            <div className="sm:col-span-2 space-y-3 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Estoque (opcional)</p>
                {form.id != null && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setOpen(false);
                      setFormatOpen(true);
                    }}
                  >
                    <ListOrdered className="mr-1 size-4" />
                    Formato de entrega
                  </Button>
                )}
              </div>
              {form.id != null ? (
                <ProductStock productId={form.id} onChanged={() => void invalidate()} />
              ) : (
                <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                  Clique em Salvar para cadastrar o produto. Depois, se quiser, você já sobe o
                  estoque aqui mesmo.
                </p>
              )}
            </div>
          </div>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            {form.id != null && (
              <Button
                variant="destructive"
                className="sm:mr-auto"
                disabled={destroy.isPending}
                onClick={() => {
                  setOpen(false);
                  if (form.id != null) destroy.mutate(form.id);
                }}
              >
                <Trash2 className="mr-1 size-4" />
                Excluir produto
              </Button>
            )}
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={formatOpen} onOpenChange={setFormatOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Formato de entrega — {form.name}</DialogTitle>
          </DialogHeader>
          <ProductFormatFields
            value={form.format}
            onChange={(format) => setForm({ ...form, format })}
            status={formatStatus}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setFormatOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={formatSave.isPending} onClick={() => formatSave.mutate()}>
              {formatSave.isPending ? "Salvando…" : "Salvar formato"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminSection>
  );
}

function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <div className={`grid gap-2 ${full ? "sm:col-span-2" : ""}`}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

/** Compra de teste (Super Admin): produto sandbox pago com saldo de teste; o servidor recusa qualquer outro caso. */
function SandboxBuyButton({ productId, productName }: { productId: number; productName: string }) {
  const pay = useServerFn(payCheckoutWallet);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState("1");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const buy = useMutation({
    mutationFn: () =>
      pay({
        data: {
          idempotencyKey: key,
          items: [{ productId, quantity: Math.max(1, Math.min(10, Number(qty) || 1)) }],
        },
      }),
    onSuccess: (r) => {
      toast.success("Compra de teste concluída.");
      setOpen(false);
      setKey(crypto.randomUUID());
      void navigate({ to: "/dashboard/pedidos", search: {} as never });
      void r;
    },
    onError: (e) => {
      toast.error((e as Error).message);
      setKey(crypto.randomUUID());
    },
  });
  return (
    <>
      <Button variant="ghost" size="sm" aria-label="Comprar teste" onClick={() => setOpen(true)}>
        <ShoppingBag className="size-4" />
        Comprar teste
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Compra de teste</DialogTitle>
          </DialogHeader>
          <p className="text-sm">{productName}</p>
          <p className="text-xs text-muted-foreground">
            Só para Super Admin. Pago com o saldo de teste (Sandbox) da sua carteira, sem dinheiro
            real. O pedido é marcado como teste e a entrega acontece na hora.
          </p>
          <div className="space-y-1">
            <Label htmlFor={`sbx-qty-${productId}`}>Quantidade (1 a 10)</Label>
            <Input
              id={`sbx-qty-${productId}`}
              type="number"
              min={1}
              max={10}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={buy.isPending} onClick={() => buy.mutate()}>
              {buy.isPending ? "Comprando…" : "Comprar com saldo de teste"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
