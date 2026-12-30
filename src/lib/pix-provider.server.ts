/**
 * Provedor do PIX de NOVOS pedidos do checkout (site_settings "payments.pix_provider"; ausente → sicoob).
 * Pedidos já criados seguem presos ao provedor gravado neles (orders.benefit_snapshot.provider).
 */
export type PixProvider = "sicoob" | "asaas";
export const PIX_PROVIDER_SETTING_KEY = "payments.pix_provider";

export async function pixProvider(): Promise<PixProvider> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("site_settings")
      .select("value")
      .eq("key", PIX_PROVIDER_SETTING_KEY)
      .maybeSingle();
    return data?.value === "asaas" ? "asaas" : "sicoob";
  } catch {
    return "sicoob";
  }
}

/** Provedor que criou o pedido (nunca muda depois da troca no Admin). */
export async function orderPixProvider(orderId: string): Promise<PixProvider> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("orders")
    .select("benefit_snapshot")
    .eq("id", orderId)
    .maybeSingle();
  const p = (data?.benefit_snapshot as { provider?: string } | null)?.provider;
  return p === "asaas" ? "asaas" : "sicoob";
}

/** Quem pode usar o PIX real do checkout com o provedor atual (modo all/admin/off do Admin). */
export async function checkoutPixAllowed(
  context: { supabase: unknown; userId: string },
  provider: PixProvider,
) {
  if (provider === "sicoob") {
    const { sicoobCheckoutAllowed } = await import("@/lib/sicoob.server");
    return sicoobCheckoutAllowed(context);
  }
  const { asaasProductionStatus } = await import("@/lib/asaas-production.server");
  const s = asaasProductionStatus();
  if (!s.configured || !s.chargesEnabled) return false;
  const { pixModeFromSettings } = await import("@/lib/sicoob.server");
  const mode = await pixModeFromSettings();
  if (mode === "all") return true;
  if (mode !== "admin") return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .in("role", ["admin", "super_admin"]);
  return (data ?? []).length > 0;
}

/** Pedido criado para Binance Pay: nunca gera PIX (evita cobrança dupla). */
export async function isBinanceOrder(orderId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("orders")
    .select("payment_method,benefit_snapshot")
    .eq("id", orderId)
    .maybeSingle();
  return (
    data?.payment_method === "binance_pay" ||
    (data?.benefit_snapshot as { provider?: string } | null)?.provider === "binance"
  );
}

/** Recarga de carteira usa Sicoob só quando ele é o provedor oficial E o checkout Sicoob está liberado. */
export function walletTopupUsesSicoob(provider: PixProvider, sicoobAllowed: boolean): boolean {
  return provider === "sicoob" && sicoobAllowed;
}
