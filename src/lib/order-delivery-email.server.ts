import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";

// One-shot delivery notice: runs from the existing authenticated minute callback.
// A marker event per order keeps the notice single-send; orders that cannot be
// emailed (no address, internal QA account, customer opted out) are marked too so
// the sweep never loops on them. A failed send (e.g. sender domain not verified)
// is left unmarked and retried on the next minute.
const SITE_ORIGIN = "https://francocontingencia.com";
// Long enough that a late DNS verification still notifies recent buyers, short
// enough that a delivery from weeks ago never arrives as a surprise "your product
// came in" e-mail. Orders outside this window are never emailed.
const LOOKBACK_DAYS = 7;
// Only deliveries made after this notice existed are emailed on their own. The
// orders below are owner-approved exceptions: delivered before the feature
// shipped and never notified. Everything older stays site-notice only.
const SHIPPED_AT = "2026-11-03T17:36:00Z";
const BACKFILL_ORDER_NUMBERS = new Set<number>([123]);
const BATCH = 10;
const CANDIDATE_LIMIT = 500;
const MARKER = "delivery_email_sent";

export interface DeliveryEmailOutcome {
  evaluated: number;
  sent: number;
  skipped: number;
  stoppedEarly: boolean;
}

export async function sendPendingDeliveryEmails(): Promise<DeliveryEmailOutcome> {
  const db = supabaseAdmin;
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString();

  const { data: orders, error: ordersError } = await db
    .from("orders")
    .select("id,order_number,user_id,status,payment_status,updated_at")
    .in("status", ["delivered", "completed"])
    .eq("payment_status", "confirmed")
    .gte("updated_at", since)
    // Same rule as below, pushed into the query: a short batch must never be
    // filled by orders that will be filtered out before sending.
    .or(
      `updated_at.gte.${SHIPPED_AT},order_number.in.(${[...BACKFILL_ORDER_NUMBERS].join(",")})`,
    )
    .order("updated_at", { ascending: true })
    // Candidate window is wider than BATCH: already-emailed orders are filtered
    // below, so a small limit would starve newer orders behind marked ones.
    .limit(CANDIDATE_LIMIT);
  if (ordersError || !orders?.length) {
    return { evaluated: 0, sent: 0, skipped: 0, stoppedEarly: false };
  }

  const ids = orders.map((o) => o.id);
  const { data: marked } = await db
    .from("order_events")
    .select("order_id")
    .in("order_id", ids)
    .eq("event_type", MARKER);
  const already = new Set((marked ?? []).map((m) => m.order_id));
  const pending = orders
    .filter(
      (o) =>
        !already.has(o.id) &&
        ((o.updated_at ?? "") >= SHIPPED_AT || BACKFILL_ORDER_NUMBERS.has(Number(o.order_number))),
    )
    .slice(0, BATCH);

  let sent = 0;
  let skipped = 0;
  let stoppedEarly = false;

  const mark = (orderId: string, description: string) =>
    db.from("order_events").insert({ order_id: orderId, event_type: MARKER, description });

  for (const order of pending) {
    const { data: profile } = await db
      .from("profiles")
      .select("user_id,email,display_name,username,is_qa_account")
      .eq("user_id", order.user_id)
      .maybeSingle();
    if (!profile || !profile.email || profile.is_qa_account) {
      await mark(order.id, "Aviso de entrega não enviado por e-mail (no_email).");
      skipped++;
      continue;
    }

    const { data: prefs } = await db
      .from("customer_preferences")
      .select("email_orders")
      .eq("user_id", order.user_id)
      .maybeSingle();
    if (prefs && prefs.email_orders === false) {
      await mark(order.id, "Aviso de entrega não enviado por e-mail (opted_out).");
      skipped++;
      continue;
    }

    try {
      const result = await sendTemplateEmail("order-delivered", profile.email, {
        templateData: {
          name: profile.display_name || profile.username,
          orderNumber: order.order_number,
          link: `${SITE_ORIGIN}/dashboard/ativos?pedido=${order.id}`,
        },
        idempotencyKey: `order-delivered-${order.id}`,
      });
      await mark(
        order.id,
        result.sent
          ? "Aviso de entrega enviado por e-mail."
          : "Aviso de entrega não enviado: destinatário dispensado.",
      );
      if (result.sent) sent++;
      else skipped++;
    } catch {
      // Sender not ready (domain pending) or provider refusal: retry next minute.
      stoppedEarly = true;
      break;
    }
  }

  return { evaluated: pending.length, sent, skipped, stoppedEarly };
}
