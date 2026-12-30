/** Seções reordenáveis da Home (o topo com banner/boas-vindas fica sempre primeiro). */
export const HOME_SECTIONS = [
  { id: "ativos", label: "Ativos por categoria" },
  { id: "mais-vendidos", label: "Mais vendidos" },
  { id: "venda-conosco", label: "Venda conosco (fornecedores)" },
  { id: "bms", label: "Estoque de BMs com gastos" },
] as const;

export type HomeSectionId = (typeof HOME_SECTIONS)[number]["id"];
export const HOME_ORDER_KEY = "home.section_order";
const DEFAULT: HomeSectionId[] = HOME_SECTIONS.map((s) => s.id);

/** Lê a ordem salva; ignora ids desconhecidos e acrescenta os faltantes na ordem padrão. */
export function parseHomeOrder(raw: string | null | undefined): HomeSectionId[] {
  const valid = new Set<string>(DEFAULT);
  const seen = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s, i, a) => valid.has(s) && a.indexOf(s) === i) as HomeSectionId[];
  return [...seen, ...DEFAULT.filter((id) => !seen.includes(id))];
}

export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item as T);
  return next;
}
