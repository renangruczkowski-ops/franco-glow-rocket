import { createServerFn } from "@tanstack/react-start";

export const getPublicSections = createServerFn({ method: "GET" }).handler(async () => {
  // Lido no servidor: a tabela não tem leitura direta pelo navegador; só estas três colunas saem daqui.
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data, error } = await db.from("section_visibility").select("key,visible,sort_order");
  if (error) throw new Error("Não foi possível consultar as seções.");
  const map: Record<string, boolean> = {};
  const order: Record<string, number> = {};
  for (const row of data ?? []) {
    map[row.key] = row.visible;
    order[row.key] = row.sort_order;
  }
  return { map, order };
});
