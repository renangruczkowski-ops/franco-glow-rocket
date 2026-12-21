CREATE OR REPLACE FUNCTION public.wallet_pay_order_service(p_order uuid, p_user uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE o public.orders%ROWTYPE; v_key text; entry uuid; last public.wallet_ledger%ROWTYPE; new_real bigint; ref text; src text; orig_env text; all_sandbox boolean;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF o.id IS NULL OR o.user_id <> p_user THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF NOT public.has_role(p_user, 'super_admin') THEN RAISE EXCEPTION 'WALLET_PAY_NOT_ALLOWED'; END IF;
  IF o.payment_method <> 'wallet' THEN RAISE EXCEPTION 'INVALID_METHOD'; END IF;
  v_key := 'order-wallet:' || o.id;
  SELECT wl.id INTO entry FROM public.wallet_ledger wl WHERE wl.idempotency_key = v_key;
  IF entry IS NOT NULL THEN RETURN 'already_paid'; END IF;
  IF o.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF o.total_cents <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  orig_env := o.environment;
  SELECT bool_and(coalesce(p.is_sandbox,false)) INTO all_sandbox FROM public.order_items oi JOIN public.products p ON p.id = oi.product_id WHERE oi.order_id = o.id;
  FOREACH src IN ARRAY ARRAY[o.environment, 'sandbox'] LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(o.user_id::text || ':' || src, 0));
    SELECT * INTO last FROM public.wallet_ledger wl WHERE wl.user_id = o.user_id AND wl.environment = src ORDER BY wl.created_at DESC, wl.id DESC LIMIT 1;
    new_real := coalesce(last.real_balance_after_cents, 0) - o.total_cents;
    EXIT WHEN new_real >= 0;
  END LOOP;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (o.user_id, v_key, 'purchase', -o.total_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Pedido #' || o.order_number, 'order', o.id, jsonb_build_object('order_environment', o.environment), src)
  RETURNING id INTO entry;
  IF src = 'sandbox' AND coalesce(all_sandbox,false) AND o.environment <> 'sandbox' THEN
    -- Pedido só com produtos de teste pago com saldo de teste: o pedido vira teste para a entrega sandbox ocorrer.
    UPDATE public.orders SET environment = 'sandbox' WHERE id = o.id;
    o.environment := 'sandbox';
  END IF;
  IF src <> orig_env THEN
    UPDATE public.orders SET benefit_snapshot = coalesce(benefit_snapshot, '{}'::jsonb) || jsonb_build_object('test_purchase', true, 'paid_with', 'sandbox_wallet') WHERE id = o.id;
    INSERT INTO public.order_events (order_id, event_type, description, actor_user_id)
    VALUES (o.id, 'test_purchase', 'Compra de teste do Super Admin paga com saldo de teste (sem dinheiro real).', p_user);
  END IF;
  ref := 'wallet:' || entry;
  INSERT INTO public.payment_attempts (order_id, method, amount_cents, status, external_reference, environment)
  VALUES (o.id, 'wallet', o.total_cents, 'pending', ref, o.environment);
  RETURN private.pix_confirm_order(o.id, ref, o.total_cents, CASE WHEN src <> orig_env THEN 'saldo de teste' ELSE 'saldo da carteira' END);
END $function$;