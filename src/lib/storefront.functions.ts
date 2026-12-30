import { createServerFn } from "@tanstack/react-start";
import type { RawCatalog } from "@/lib/catalog";

/**
 * Leitura pública da vitrine. A função do banco só devolve produtos ativos/não arquivados
 * e colunas editoriais (sem custo, fornecedor ou origem); a execução é restrita ao servidor.
 */
export const getStorefrontCatalog = createServerFn({ method: "GET" }).handler(
  async (): Promise<RawCatalog> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("storefront_catalog");
    if (error) throw new Error("Não foi possível carregar o catálogo.");
    // Catálogo em preparação: não enviar nomes, descrições, preços ou IDs dos
    // produtos ao navegador, inclusive de clientes autenticados. Os dados ficam
    // intactos no Admin para revisão antes da abertura da vitrine.
    const catalog = (data ?? {}) as unknown as RawCatalog;
    // The RPC omits same-origin hosted assets. Read only gallery columns for IDs
    // already authorized by that RPC; never widen product visibility here.
    const visibleIds = (catalog.products ?? []).filter((p) => !p.gallery?.length).map((p) => p.id);
    if (visibleIds.length) {
      const galleries = await supabaseAdmin
        .from("products")
        .select("id,gallery")
        .in("id", visibleIds);
      if (galleries.error) throw new Error("Não foi possível carregar as fotos dos produtos.");
      const byId = new Map((galleries.data ?? []).map((row) => [row.id, row.gallery]));
      for (const product of catalog.products ?? []) {
        if (!product.gallery?.length) product.gallery = byId.get(product.id) ?? [];
      }
    }
    // Exceção: produtos fictícios de QA (nome começando com "[TESTE]") ficam
    // visíveis para permitir o teste ponta a ponta do cliente.
    const qa = (catalog.products ?? []).filter((p) =>
      String((p as { name?: string }).name ?? "").startsWith("[TESTE]"),
    );
    // O estoque mostrado vem das unidades realmente disponíveis no inventário,
    // não do campo manual do produto (evita mostrar 3 quando só há 2).
    const ids = qa.map((p) => Number((p as { id?: number }).id)).filter(Number.isFinite);
    if (ids.length) {
      const { data: inv } = await supabaseAdmin
        .from("inventory_items")
        .select("product_id")
        .in("product_id", ids)
        .eq("status", "available");
      const counts = new Map<number, number>();
      for (const row of inv ?? [])
        counts.set(Number(row.product_id), (counts.get(Number(row.product_id)) ?? 0) + 1);
      for (const p of qa as Array<{ id?: number; stock?: number }>)
        p.stock = counts.get(Number(p.id)) ?? 0;
    }
    // Produtos comerciais: tudo que o Admin marcou como visível (o banco já filtra visível/não arquivado).
    const launched = (catalog.products ?? []).filter(
      (p) => !String((p as { name?: string }).name ?? "").startsWith("[TESTE]"),
    );
    return { categories: catalog.categories ?? [], products: [...launched, ...qa] };
  },
);
