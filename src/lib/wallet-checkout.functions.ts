import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkoutItemsSchema } from "@/lib/quantity-discounts";

const input = z.object({
  idempotencyKey: z.string().uuid(),
  items: checkoutItemsSchema,
  couponCode: z.string().trim().max(40).optional(),
});

const messages: Record<string, string> = {
  INSUFFICIENT_BALANCE: "Saldo insuficiente para este pedido.",
  WALLET_PAY_NOT_ALLOWED: "Pagamento com saldo ainda não está liberado.",
  ACCOUNT_FROZEN: "Sua carteira está bloqueada. Fale com o suporte.",
};

/** Paga o pedido com o saldo real da carteira. Somente Super Admin (checado no servidor e no banco). */
export const payCheckoutWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ context, data }) => {
    const { createCheckoutOrderCore } = await import("@/lib/checkout.server");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { orderId } = await createCheckoutOrderCore(context as never, data, "wallet");
    const { data: result, error } = await db.rpc("wallet_pay_order_service", {
      p_order: orderId,
      p_user: context.userId,
    });
    if (error) {
      const code = Object.keys(messages).find((k) => error.message.includes(k));
      // Sem débito: cancela o pedido e devolve a reserva.
      const { data: held } = await db
        .from("inventory_reservations")
        .select("inventory_item_id")
        .eq("order_id", orderId)
        .eq("status", "active");
      const ids = (held ?? []).map((x) => x.inventory_item_id);
      if (ids.length) {
        await db
          .from("inventory_reservations")
          .update({ status: "expired" })
          .eq("order_id", orderId)
          .in("inventory_item_id", ids);
        await db
          .from("inventory_items")
          .update({ status: "available", reserved_until: null })
          .in("id", ids)
          .eq("status", "reserved");
      }
      await db
        .from("orders")
        .update({ status: "cancelled" })
        .eq("id", orderId)
        .eq("status", "awaiting_payment");
      throw new Error(code ? messages[code] : "Não foi possível pagar com o saldo.");
    }
    return { orderId, result: String(result) };
  });
