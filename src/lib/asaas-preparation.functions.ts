import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";

async function access(
  context: { userId: string; claims: Record<string, unknown>; supabase: any },
  permission: string,
) {
  const roles = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .in("role", ["admin", "super_admin"]);
  if (roles.error || !roles.data?.length)
    throw new Error("Acesso restrito a Admin ou Super Admin.");
  const db = await admin(context, permission);
  const profile = await db
    .from("profiles")
    .select("account_status")
    .eq("user_id", context.userId)
    .maybeSingle();
  if (profile.error || profile.data?.account_status !== "active")
    throw new Error("Conta Admin precisa estar ativa.");
  return db;
}
export const getAsaasPreparation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await access(context, "finance:read");
    const [roles, products, preparations] = await Promise.all([
      db.from("user_roles").select("user_id").in("role", ["admin", "super_admin"]),
      db
        .from("products")
        .select("id,name,price_cents,stock")
        .eq("active", true)
        .eq("visible", true)
        .eq("is_sandbox", false)
        .eq("delivery_type", "digital_stock")
        .is("archived_at", null)
        .order("name"),
      db
        .from("asaas_controlled_preparations")
        .select("*")
        .order("authorized_at", { ascending: false })
        .limit(20),
    ]);
    if (roles.error || products.error || preparations.error)
      throw new Error("Não foi possível conferir a preparação.");
    const userIds = [...new Set((roles.data ?? []).map((r) => r.user_id))];
    const buyers = userIds.length
      ? await db
          .from("profiles")
          .select("user_id,email,display_name,username")
          .in("user_id", userIds)
          .eq("account_status", "active")
      : { data: [], error: null };
    const orderIds = (preparations.data ?? []).map((r) => r.order_id);
    const [orders, attempts] = orderIds.length
      ? await Promise.all([
          db.from("orders").select("id,order_number,status,payment_status").in("id", orderIds),
          db.from("payment_attempts").select("order_id").in("order_id", orderIds),
        ])
      : [
          { data: [], error: null },
          { data: [], error: null },
        ];
    if (buyers.error || orders.error || attempts.error)
      throw new Error("Não foi possível conferir as contas e pedidos.");
    return {
      buyers: buyers.data ?? [],
      products: products.data ?? [],
      preparations: (preparations.data ?? []).map((p) => {
        const order = orders.data?.find((o) => o.id === p.order_id);
        return {
          ...p,
          orderNumber: order?.order_number ?? null,
          canCancel:
            p.status === "prepared" &&
            order?.status === "awaiting_payment" &&
            order.payment_status === "pending" &&
            !attempts.data?.some((a) => a.order_id === p.order_id),
        };
      }),
    };
  });
export const prepareAsaasControlledOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        buyerId: z.string().uuid(),
        productId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(100),
        amountCents: z.number().int().positive().max(100_000_000),
        authorization: z.string().trim().min(5).max(500),
        idempotencyKey: z.string().uuid(),
        confirmed: z.literal(true),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const db = await access(context, "finance:write");
    const { assertPurchaseIdentity } = await import("@/lib/identity.server");
    await assertPurchaseIdentity(data.buyerId);
    const result = await db.rpc("asaas_prepare_controlled_service", {
      p_actor: context.userId,
      p_buyer: data.buyerId,
      p_product: data.productId,
      p_quantity: data.quantity,
      p_amount: data.amountCents,
      p_authorization: data.authorization,
      p_key: data.idempotencyKey,
    });
    if (result.error) {
      const allowed = [
        "Comprador precisa ser Admin ativo",
        "Já existe um escopo controlado",
        "Valor informado diverge",
        "Estoque de produção insuficiente",
        "Produto digital de produção indisponível",
        "Preparação divergente",
        "Preparação já cancelada",
      ];
      throw new Error(
        allowed.some((s) => result.error.message.startsWith(s))
          ? result.error.message
          : "Não foi possível preparar o pedido; nenhuma cobrança foi gerada.",
      );
    }
    return { orderId: result.data };
  });
export const cancelAsaasPreparation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ orderId: z.string().uuid() }).strict().parse(input),
  )
  .handler(async ({ context, data }) => {
    const db = await access(context, "finance:write");
    const result = await db.rpc("asaas_cancel_preparation_service", {
      p_actor: context.userId,
      p_order: data.orderId,
    });
    if (result.error)
      throw new Error(
        "Não foi possível cancelar: confira se alguma cobrança foi iniciada ou o pedido foi alterado.",
      );
    return { status: result.data };
  });
