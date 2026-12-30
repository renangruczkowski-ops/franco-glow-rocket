import { z } from "zod";

// Restrição OPCIONAL de teste controlado (configuração privada, só service-role).
// Sem escopo gravado, a produção processa normalmente todos os pedidos.
// Com um escopo válido gravado, somente aquele pedido Admin processa (teste controlado).
// Escopo inválido ou público falha fechado; fora de produção ou com cobranças off, sempre falso.
export const ASAAS_CONTROLLED_TEST_KEY = "payments.asaas_controlled_test";
const scopeSchema = z
  .object({
    orderId: z.string().uuid(),
    userId: z.string().uuid(),
    authorizedAt: z.string().datetime({ offset: true }),
    amountCents: z.number().int().positive(),
    items: z
      .array(
        z.object({ productId: z.number().int().positive(), quantity: z.number().int().positive() }),
      )
      .min(1),
  })
  .strict();

/** Fail closed; payment IDs come from the persisted attempt, never from webhook claims. */
export async function mayProcessAsaasControlledTest(input: {
  orderId?: string;
  paymentId?: string;
  userId?: string;
}): Promise<boolean> {
  if (
    process.env["ASAAS_ENVIRONMENT"] !== "production" ||
    process.env["ASAAS_CHARGES_ENABLED"] !== "true"
  )
    return false;
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const setting = await db
    .from("site_settings")
    .select("value,is_public")
    .eq("key", ASAAS_CONTROLLED_TEST_KEY)
    .maybeSingle();
  if (setting.error) return false;
  if (!setting.data) return true; // Sem escopo: operação normal, sem restrição.
  const parsed = scopeSchema.safeParse(setting.data.value);
  if (setting.data.is_public !== false || !parsed.success) return false;
  const scope = parsed.data;
  if (
    (input.orderId && input.orderId !== scope.orderId) ||
    (input.userId && input.userId !== scope.userId)
  )
    return false;
  if (!input.orderId && !input.paymentId) return false;
  if (input.paymentId) {
    const attempt = await db
      .from("payment_attempts")
      .select("order_id,environment,method,amount_cents")
      .eq("external_reference", `asaas-prd:${input.paymentId}`)
      .maybeSingle();
    if (
      attempt.error ||
      !attempt.data ||
      attempt.data.order_id !== scope.orderId ||
      attempt.data.environment !== "production" ||
      attempt.data.method !== "pix" ||
      attempt.data.amount_cents !== scope.amountCents
    )
      return false;
  }
  const [order, profile, roles, items] = await Promise.all([
    db
      .from("orders")
      .select("user_id,environment,total_cents,created_at")
      .eq("id", scope.orderId)
      .maybeSingle(),
    db.from("profiles").select("account_status").eq("user_id", scope.userId).maybeSingle(),
    db
      .from("user_roles")
      .select("role")
      .eq("user_id", scope.userId)
      .in("role", ["super_admin", "admin"]),
    db.from("order_items").select("product_id,quantity").eq("order_id", scope.orderId),
  ]);
  if (
    order.error ||
    profile.error ||
    roles.error ||
    items.error ||
    !order.data ||
    profile.data?.account_status !== "active" ||
    !roles.data?.length
  )
    return false;
  if (
    order.data.user_id !== scope.userId ||
    order.data.environment !== "production" ||
    order.data.total_cents !== scope.amountCents ||
    !(Date.parse(order.data.created_at) >= Date.parse(scope.authorizedAt))
  )
    return false;
  const canonical = (rows: Array<{ productId: number; quantity: number }>) =>
    JSON.stringify([...rows].sort((a, b) => a.productId - b.productId || a.quantity - b.quantity));
  return (
    canonical(
      (items.data ?? []).map((item) => ({
        productId: Number(item.product_id),
        quantity: item.quantity,
      })),
    ) === canonical(scope.items)
  );
}
