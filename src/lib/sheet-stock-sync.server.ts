// Mantém a planilha Google da dona igual ao estoque do site, uma coluna por informação:
// F "Subiu no site" (escrita ao subir) · G "Situação" · H "Venda" · I "Nº no estoque" · J "Observação" (livre, nunca escrita) · K "Total disponível no site".
// Roda na rotina autenticada de cada minuto, só lê o estoque e escreve na planilha: nunca altera venda, reserva ou entrega.
import { saleSheetText } from "@/lib/invite-link-age";

type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_sheets/v4";
const STATE_KEY = "sheet_stock_sync";
const BLOCK_MS = 30 * 60 * 1000;

export const SHEET_COLUMNS = {
  uploaded: { col: "F", header: "Subiu no site" },
  situation: { col: "G", header: "Situação" },
  sale: { col: "H", header: "Venda" },
  number: { col: "I", header: "Nº no estoque" },
  note: { col: "J", header: "Observação" },
  total: { col: "K", header: "Total disponível no site" },
} as const;

/** Texto da coluna Situação a partir da situação real da unidade no estoque. */
export function situationText(status: string | undefined): string {
  if (status === "available") return "🟢 Disponível";
  if (status === "reserved") return "🟡 Reservada (pagamento em andamento)";
  if (status === "sold") return "🔴 Vendido";
  if (status === "disabled") return "⏸️ Pausada";
  return "⚪ Fora do site";
}

/** Numera de 1 até N só as unidades à venda, na ordem da planilha; as demais ficam sem número. */
export function numberSheetRows(
  rows: Array<{ row: number; available: boolean }>,
  previouslyNumbered: number[] = [],
) {
  const available = rows
    .filter((r) => r.available)
    .map((r) => r.row)
    .sort((x, y) => x - y);
  const touched = [...new Set([...rows.map((r) => r.row), ...previouslyNumbered])].sort(
    (x, y) => x - y,
  );
  const numberOf = new Map(available.map((row, i) => [row, i + 1]));
  return { available, cells: touched.map((row) => ({ row, value: numberOf.get(row) ?? "" })) };
}

type SheetMark = { sig: string; rows: number[] };
type State = { blocked_until?: number; sheets?: Record<string, SheetMark> };
type Cell = { range: string; values: Array<Array<string | number>> };
type Item = {
  status: string;
  product_id: number;
  sold_order_item_id: string | null;
  delivered_at: string | null;
};
type SheetGroup = {
  spreadsheet_id: string;
  sheet_id: number;
  product?: number;
  rows: Array<{ row: number; item: string }>;
};

function headers() {
  const lovable = process.env["LOVABLE_API_KEY"];
  const sheets = process.env["GOOGLE_SHEETS_API_KEY"];
  if (!lovable || !sheets) return null;
  return {
    Authorization: `Bearer ${lovable}`,
    "X-Connection-Api-Key": sheets,
    "Content-Type": "application/json",
  };
}

const quote = (title: string) => `'${title.replace(/'/g, "''")}'`;

export async function syncSoldToOwnerSheet(db: Db, now = Date.now()) {
  const { data: st } = await db
    .from("ops_alert_state")
    .select("value")
    .eq("key", STATE_KEY)
    .maybeSingle();
  const state = (st?.value ?? {}) as State;
  if (Number(state.blocked_until ?? 0) > now) return { status: "waiting" as const };

  // Linhas ligadas à planilha (unidade apagada some daqui pelo CASCADE).
  const { data: allRows } = await db
    .from("sheet_stock_rows")
    .select("spreadsheet_id,sheet_id,inventory_item_id,row_number")
    .limit(5000);
  if (!allRows?.length) return { status: "idle" as const };
  const ids = allRows.map((r) => r.inventory_item_id as string);
  const items = new Map<string, Item>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data: part } = await db
      .from("inventory_items")
      .select("id,status,product_id,sold_order_item_id,delivered_at")
      .in("id", ids.slice(i, i + 150));
    for (const x of part ?? [])
      items.set(x.id as string, {
        status: x.status as string,
        product_id: x.product_id as number,
        sold_order_item_id: (x.sold_order_item_id as string | null) ?? null,
        delivered_at: (x.delivered_at as string | null) ?? null,
      });
  }
  const groups = new Map<string, SheetGroup>();
  for (const r of allRows) {
    const k = `${r.spreadsheet_id}:${r.sheet_id}`;
    const g = groups.get(k) ?? {
      spreadsheet_id: r.spreadsheet_id as string,
      sheet_id: r.sheet_id as number,
      rows: [],
    };
    const it = items.get(r.inventory_item_id as string);
    if (it && g.product === undefined) g.product = it.product_id;
    g.rows.push({ row: r.row_number as number, item: r.inventory_item_id as string });
    groups.set(k, g);
  }
  const totals = new Map<number, number>();
  for (const g of groups.values())
    if (g.product !== undefined && !totals.has(g.product)) {
      const { count } = await db
        .from("inventory_items")
        .select("id", { count: "exact", head: true })
        .eq("product_id", g.product)
        .eq("status", "available");
      totals.set(g.product, count ?? 0);
    }

  // Só reescreve a aba quando muda a situação de alguma linha ou o total do produto.
  const prev = state.sheets ?? {};
  const changed: Array<{
    key: string;
    g: SheetGroup;
    total: number;
    sig: string;
    available: number[];
  }> = [];
  for (const [key, g] of groups) {
    if (g.product === undefined) continue;
    const total = totals.get(g.product) ?? 0;
    const sorted = [...g.rows].sort((a, b) => a.row - b.row);
    const sig = `${total}|${sorted.map((r) => `${r.row}:${items.get(r.item)?.status ?? "-"}`).join(",")}`;
    if (prev[key]?.sig === sig) continue;
    changed.push({
      key,
      g,
      total,
      sig,
      available: sorted.filter((r) => items.get(r.item)?.status === "available").map((r) => r.row),
    });
  }
  if (!changed.length) return { status: "idle" as const };
  const h = headers();
  if (!h) return { status: "no_credentials" as const };

  // Pedido de cada unidade vendida, para a coluna Venda.
  const soldOi = [
    ...new Set(
      changed.flatMap((c) =>
        c.g.rows.map((r) => items.get(r.item)?.sold_order_item_id).filter((v): v is string => !!v),
      ),
    ),
  ];
  const orderOf = new Map<string, number>();
  if (soldOi.length) {
    const { data: ois } = await db.from("order_items").select("id,order_id").in("id", soldOi);
    const orderIds = [...new Set((ois ?? []).map((o) => o.order_id as string))];
    const { data: orders } = orderIds.length
      ? await db.from("orders").select("id,order_number").in("id", orderIds)
      : { data: [] };
    for (const o of ois ?? []) {
      const n = (orders ?? []).find((x) => x.id === o.order_id)?.order_number;
      if (n) orderOf.set(o.id as string, n as number);
    }
  }

  const fail = async (status: number) => {
    await db.from("ops_alert_state").upsert({
      key: STATE_KEY,
      value: { ...state, blocked_until: now + BLOCK_MS, last_status: status },
      updated_at: new Date(now).toISOString(),
    });
    return { status: "error" as const, http: status };
  };
  const applied: Record<string, SheetMark> = { ...prev };
  const C = SHEET_COLUMNS;
  let written = 0;
  for (const spreadsheetId of new Set(changed.map((c) => c.g.spreadsheet_id))) {
    // O nome da aba pode mudar; o número fixo da aba é a referência.
    const meta = await fetch(
      `${GATEWAY_URL}/spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title)`,
      { headers: h },
    );
    if (!meta.ok) {
      console.error(`Sheets meta failed [${meta.status}]: ${(await meta.text()).slice(0, 300)}`);
      return fail(meta.status);
    }
    const tabs =
      (
        (await meta.json()) as {
          sheets?: Array<{ properties: { sheetId: number; title: string } }>;
        }
      ).sheets ?? [];
    const data: Cell[] = [];
    const done: typeof changed = [];
    for (const c of changed.filter((x) => x.g.spreadsheet_id === spreadsheetId)) {
      const title = tabs.find((t) => t.properties.sheetId === c.g.sheet_id)?.properties.title;
      if (!title) continue;
      const t = quote(title);
      // Cabeçalhos escritos célula a célula: a coluna Observação (entre Nº e Total) é da dona e nunca é tocada.
      data.push({
        range: `${t}!${C.situation.col}1:${C.number.col}1`,
        values: [[C.situation.header, C.sale.header, C.number.header]],
      });
      data.push({ range: `${t}!${C.total.col}1`, values: [[C.total.header]] });
      data.push({ range: `${t}!${C.total.col}2`, values: [[c.total]] });
      const { cells } = numberSheetRows(
        c.g.rows.map((r) => ({ row: r.row, available: items.get(r.item)?.status === "available" })),
        prev[c.key]?.rows ?? [],
      );
      const itemOfRow = new Map(c.g.rows.map((r) => [r.row, items.get(r.item)]));
      for (const cell of cells) {
        const it = itemOfRow.get(cell.row);
        if (!it) {
          data.push({ range: `${t}!${C.number.col}${cell.row}`, values: [[""]] });
          continue;
        }
        const sale =
          it.status === "sold"
            ? saleSheetText(
                it.sold_order_item_id ? (orderOf.get(it.sold_order_item_id) ?? null) : null,
                it.delivered_at,
              )
            : "";
        data.push({
          range: `${t}!${C.situation.col}${cell.row}:${C.number.col}${cell.row}`,
          values: [[situationText(it.status), sale, cell.value]],
        });
      }
      done.push(c);
    }
    if (!data.length) continue;
    const res = await fetch(`${GATEWAY_URL}/spreadsheets/${spreadsheetId}/values:batchUpdate`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({ valueInputOption: "RAW", data }),
    });
    if (!res.ok) {
      // 403 = a conta ligada não pode editar a planilha: espera 30 min antes de tentar de novo.
      console.error(`Sheets write failed [${res.status}]: ${(await res.text()).slice(0, 300)}`);
      return fail(res.status);
    }
    for (const c of done) applied[c.key] = { sig: c.sig, rows: c.available };
    const soldIds = done.flatMap((c) =>
      c.g.rows.filter((r) => items.get(r.item)?.status === "sold").map((r) => r.item),
    );
    if (soldIds.length)
      await db
        .from("sheet_stock_rows")
        .update({ marked_sold_at: new Date(now).toISOString() })
        .in("inventory_item_id", soldIds)
        .is("marked_sold_at", null);
    written += done.length;
  }
  await db.from("ops_alert_state").upsert({
    key: STATE_KEY,
    value: { sheets: applied },
    updated_at: new Date(now).toISOString(),
  });
  return { status: "marked" as const, sheets: written };
}
