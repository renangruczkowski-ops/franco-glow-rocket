import {
  AtSign,
  Bot,
  BriefcaseBusiness,
  Globe2,
  Instagram,
  LayoutGrid,
  Mail,
  MessageCircle,
  PanelsTopLeft,
  ShieldCheck,
  Store,
  Video,
  type LucideIcon,
} from "lucide-react";
import { customerProductName, isQaName } from "@/lib/product-display";
import { parseProductDetails, type ProductDetails } from "@/lib/product-details-preview";
import { readProductTop, type ProductTop } from "./product-tops";

/**
 * Vitrine pública. Fonte de verdade: public.products + public.product_categories
 * (lidas pelo servidor via storefront_catalog — só colunas editoriais, nunca custo/fornecedor).
 * Este módulo só contém tipos, ícones de apresentação e funções puras; não há produtos fixos no código.
 * O estoque exibido é o campo editorial products.stock; unidades reais (inventory_items) são outra fase.
 */

export type Category = {
  id: string;
  name: string;
  detail: string;
  icon: LucideIcon;
  aliases: string[];
};

export type Product = {
  id: number;
  category: string;
  platform: string;
  name: string;
  description: string;
  attributes: string[];
  bullets: string[];
  price: number;
  /** "Preço original" do cadastro (riscado na vitrine); null quando não houver. */
  originalPrice?: number | null;
  /** Detalhes e perguntas frequentes do próprio produto. */
  details?: ProductDetails;
  stock: number;
  highlight: number;
  /** Grupo editorial; undefined = cadastro legado, null = sem Top. */
  top?: ProductTop | null | undefined;
  tag: string;
  /** Visível mas temporariamente indisponível para compra (Admin: "disponível" desligado). */
  available: boolean;
  /** Produto fictício de QA (uso interno da equipe; o nome exibido não traz o marcador). */
  isQa?: boolean;
  /** Fotos cadastradas (somente https); vazio quando a vitrine não envia imagens. */
  gallery?: string[];
};

export type Catalog = { products: Product[]; categories: Category[] };

const icons: Record<string, LucideIcon> = {
  facebook: BriefcaseBusiness,
  instagram: Instagram,
  google: Globe2,
  tiktok: Video,
  "tiktok-shop": Store,
  whatsapp: MessageCircle,
  paginas: PanelsTopLeft,
  proxy: ShieldCheck,
  gmail: Mail,
  outlook: AtSign,
  ferramentas: Bot,
  "ferramentas-automacao": Bot,
};

export function iconFor(key: string | null | undefined): LucideIcon {
  return (key && icons[key]) || LayoutGrid;
}

type RawCategory = {
  slug: string;
  name: string;
  description: string | null;
  icon_key: string | null;
  aliases?: string[] | null;
};
type RawProduct = {
  id: number;
  category: string;
  platform: string;
  name: string;
  description: string;
  price_cents: number;
  compare_at_cents?: number | null;
  stock: number;
  attributes: ProductMeta | null;
  available?: boolean;
  gallery?: string[] | null;
};
export type ProductMeta = { tag?: string; list?: string[]; rank?: number; top?: ProductTop | null };
export type RawCatalog = { categories?: RawCategory[]; products?: RawProduct[] };

/** Atributos derivados da descrição ("Base — a · b · c. ...") quando não houver lista salva. */
function attributesFromDescription(description: string): string[] {
  const part = description.split("—")[1]?.split(".")[0] ?? "";
  return part
    .split("·")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function mapProduct(raw: RawProduct): Product {
  const meta: Record<string, unknown> =
    raw.attributes && typeof raw.attributes === "object" && !Array.isArray(raw.attributes)
      ? raw.attributes
      : {};
  const list = Array.isArray(meta["list"])
    ? (meta["list"] as unknown[]).filter((item): item is string => typeof item === "string")
    : attributesFromDescription(raw.description);
  const tag = typeof meta["tag"] === "string" && meta["tag"] ? meta["tag"] : raw.platform;
  const rank = typeof meta["rank"] === "number" ? meta["rank"] : 0;
  return {
    id: Number(raw.id),
    category: raw.category,
    platform: raw.platform,
    name: customerProductName(raw.name),
    isQa: isQaName(raw.name),
    // Produtos de QA: a descrição interna ("produto de teste", "dados fictícios") não vai para a tela.
    description: isQaName(raw.name)
      ? "Entrega digital liberada na sua conta após a confirmação do pagamento."
      : raw.description,
    attributes: list,
    bullets: [
      ...list.map((attribute) => `${attribute}: característica confirmada antes da entrega.`),
      "Entrega digital feita na sua conta Franco e no e-mail cadastrado.",
    ],
    price: Number(raw.price_cents) / 100,
    originalPrice:
      raw.compare_at_cents != null && Number(raw.compare_at_cents) > Number(raw.price_cents)
        ? Number(raw.compare_at_cents) / 100
        : null,
    details: parseProductDetails(raw.attributes),
    stock: raw.available === false ? 0 : Math.max(0, Number(raw.stock) || 0),
    highlight: rank,
    top: meta["top"] === undefined ? undefined : readProductTop(meta["top"]),
    tag,
    available: raw.available !== false,
    gallery: Array.isArray(raw.gallery)
      ? raw.gallery
          .filter(
            (url): url is string =>
              typeof url === "string" &&
              (/^https:\/\//.test(url) || /^\/__l5e\/assets-v1\//.test(url)),
          )
          .slice(0, 8)
      : [],
  };
}

export function mapCatalog(raw: RawCatalog | null | undefined): Catalog {
  return {
    categories: (raw?.categories ?? []).map((category) => ({
      id: category.slug,
      name: category.name,
      detail: category.description ?? "",
      icon: iconFor(category.icon_key ?? category.slug),
      aliases: Array.isArray(category.aliases) ? category.aliases : [],
    })),
    products: (raw?.products ?? []).map(mapProduct),
  };
}

export function categoryCount(products: Product[], id: string) {
  return products.filter((product) => product.category === id).length;
}

export function categoryName(categories: Category[], id: string) {
  return categories.find((category) => category.id === id)?.name ?? "Todas";
}

export function findProduct(products: Product[], id: number) {
  return products.find((product) => product.id === id);
}

/** Resolve slugs antigos de categoria (links preservados após renomear). */
export function resolveCategory(categories: Category[], slug: string) {
  if (!slug) return slug;
  return (
    categories.find((category) => category.id === slug || category.aliases.includes(slug))?.id ??
    slug
  );
}

/** Vitrines: só produtos visíveis (já filtrados no servidor) e disponíveis, sem lacunas. */
/** Produtos Top vêm primeiro e sempre em sequência (Top 1, 2, 3...); depois o restante na ordem de sempre. */
/** Oferta relâmpago fica sempre em primeiro na loja e nos mais vendidos (pedido da dona). */
export const isFlashOfferTag = (p: Pick<Product, "tag">) =>
  /oferta\s+rel[aâ]mpago/i.test(p.tag ?? "");
const flashFirst = (a: Product, b: Product) =>
  Number(isFlashOfferTag(b)) - Number(isFlashOfferTag(a));

export function compareByTopThenHighlight(a: Product, b: Product) {
  return (
    flashFirst(a, b) ||
    (a.top ?? 99) - (b.top ?? 99) ||
    Number(b.id === 279) - Number(a.id === 279) ||
    b.highlight - a.highlight ||
    a.id - b.id
  );
}

export function featured(products: Product[], limit = 8) {
  return products
    .filter((product) => product.available)
    .sort(compareByTopThenHighlight)
    .slice(0, limit);
}

export function relatedProducts(products: Product[], product: Product) {
  return featured(
    products.filter((item) => item.category === product.category && item.id !== product.id),
    8,
  );
}

export type SortOption = "vendas" | "preco-asc" | "preco-desc";

export function filterProducts(
  products: Product[],
  {
    category,
    query,
    inStock,
    sort,
  }: {
    category?: string | undefined;
    query?: string | undefined;
    inStock?: boolean | undefined;
    sort?: SortOption | undefined;
  },
) {
  const term = (query ?? "").trim().toLowerCase();
  const list = products.filter((product) => {
    if (category && product.category !== category) return false;
    if (inStock && product.stock <= 0) return false;
    if (
      term &&
      !`${product.name} ${product.platform} ${product.tag} ${product.attributes.join(" ")}`
        .toLowerCase()
        .includes(term)
    )
      return false;
    return true;
  });
  if (sort === "preco-asc") return [...list].sort((a, b) => a.price - b.price);
  if (sort === "preco-desc") return [...list].sort((a, b) => b.price - a.price);
  return [...list].sort(
    (a, b) =>
      flashFirst(a, b) ||
      (category === "facebook" ? Number(b.id === 279) - Number(a.id === 279) : 0) ||
      compareByTopThenHighlight(a, b),
  );
}

export function formatPrice(value: number) {
  const [int = "0", dec = "00"] = value.toFixed(2).split(".");
  return `R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${dec}`;
}
