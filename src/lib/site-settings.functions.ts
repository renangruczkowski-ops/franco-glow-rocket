import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Textos públicos do site (site_settings com is_public). Leitura pública, sem sessão. */
export const getPublicSiteSettings = createServerFn({ method: "GET" }).handler(async () => {
  const client = createClient<Database>(
    process.env["SUPABASE_URL"]!,
    process.env["SUPABASE_PUBLISHABLE_KEY"]!,
    {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    },
  );
  const { data, error } = await client
    .from("site_settings")
    .select("key,value")
    .eq("is_public", true);
  if (error) throw new Error("Não foi possível carregar os textos do site.");
  const map: Record<string, string> = {};
  for (const row of data ?? []) if (typeof row.value === "string") map[row.key] = row.value;
  return map;
});
