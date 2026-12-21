CREATE OR REPLACE FUNCTION public.finance_summary_service(p_since timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH paid AS (
    SELECT o.id, o.created_at, coalesce(o.total_cents, 0)::bigint AS total, coalesce(o.discount_cents, 0)::bigint AS discount
    FROM public.orders o
    LEFT JOIN public.profiles p ON p.user_id = o.user_id
    WHERE o.created_at >= p_since
      AND coalesce(o.environment, 'production') = 'production'
      AND o.payment_status = 'confirmed'
      AND o.status IS DISTINCT FROM 'cancelled'
      AND coalesce(o.benefit_snapshot ->> 'test_purchase', '') <> 'true'
      AND coalesce(o.benefit_snapshot ->> 'paid_with', '') <> 'sandbox_wallet'
      AND coalesce(p.is_qa_account, false) = false
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = o.user_id)
      AND NOT (
        lower(coalesce(p.username, '')) ~ '^(qa[._-]|qaobj)'
        OR position('teste' in lower(coalesce(p.username, ''))) > 0
        OR lower(coalesce(p.username, '')) IN ('gmh2811', 'atend.francocontingencia')
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.order_items i
        LEFT JOIN public.products pr ON pr.id = i.product_id
        WHERE i.order_id = o.id
          AND (coalesce(pr.is_sandbox, false) OR coalesce(i.product_name, '') ~* '\[teste\]|test|tst|sandbox')
      )
  ), wallet AS (
    SELECT * FROM public.wallet_ledger WHERE environment = 'production'
  ), refund_by AS (
    SELECT w.reference_id::text AS order_id, sum(abs(coalesce(w.real_amount_cents, 0)))::bigint AS refund
    FROM wallet w JOIN paid p ON p.id::text = w.reference_id::text
    WHERE w.entry_type = 'refund' GROUP BY 1
  ), net AS (
    SELECT p.id, p.created_at, p.discount, greatest(0, p.total - coalesce(r.refund, 0)) AS net
    FROM paid p LEFT JOIN refund_by r ON r.order_id = p.id::text
  ), pts AS (
    SELECT points, created_at FROM public.loyalty_points_ledger WHERE coalesce(environment, 'production') = 'production'
  )
  SELECT jsonb_build_object(
    'revenueCents', (SELECT coalesce(sum(net), 0) FROM net),
    'refundCents', (SELECT coalesce(sum(refund), 0) FROM refund_by),
    'discountCents', (SELECT coalesce(sum(discount), 0) FROM net),
    'paidOrders', (SELECT count(*) FROM net),
    'walletRealCents', (SELECT coalesce(sum(real_amount_cents), 0) FROM wallet),
    'walletPromoCents', (SELECT coalesce(sum(promo_amount_cents), 0) FROM wallet),
    'pointsOutstanding', (SELECT coalesce(sum(points), 0) FROM pts),
    'pointsInPeriod', (SELECT coalesce(sum(points), 0) FROM pts WHERE created_at >= p_since AND points > 0),
    'couponRedemptions', (SELECT count(*) FROM public.coupon_redemptions cr WHERE cr.created_at >= p_since AND EXISTS (SELECT 1 FROM net n WHERE n.id::text = cr.order_id::text)),
    'series', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', d, 'cents', c) ORDER BY d), '[]'::jsonb)
               FROM (SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') d, sum(net) c FROM net GROUP BY 1) s)
  );
$$;
REVOKE ALL ON FUNCTION public.finance_summary_service(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_summary_service(timestamptz) TO service_role;