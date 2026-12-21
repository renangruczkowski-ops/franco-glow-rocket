ALTER TABLE public.proxy_plans
  ADD COLUMN IF NOT EXISTS quantity_step integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS quick_quantities integer[] NOT NULL DEFAULT '{1,5,10,25,50}',
  ADD COLUMN IF NOT EXISTS allowed_purposes text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS recommended_purpose text,
  ADD COLUMN IF NOT EXISTS renewal_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.proxy_subscriptions
  ADD COLUMN IF NOT EXISTS subtotal_cents bigint,
  ADD COLUMN IF NOT EXISTS coupon_code text,
  ADD COLUMN IF NOT EXISTS discount_cents bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method text;

CREATE OR REPLACE FUNCTION public.proxy_customer_pay_wallet_service(p_subscription uuid, p_user uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; fid uuid; key text; entry uuid; last public.wallet_ledger%ROWTYPE; new_real bigint; env text;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  IF s.id IS NULL OR s.owner_id <> p_user THEN RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND'; END IF;
  env := CASE WHEN s.is_qa THEN 'sandbox' ELSE 'production' END;
  IF NOT s.is_qa AND coalesce((SELECT value::text FROM public.site_settings WHERE key = 'proxy.wallet_checkout'), 'false') <> 'true' THEN
    RAISE EXCEPTION 'REAL_DEBIT_DISABLED';
  END IF;
  fid := public.proxy_fulfillment_open(s.id, p_user);
  key := 'proxy-wallet:' || fid;
  SELECT id INTO entry FROM public.wallet_ledger WHERE idempotency_key = key;
  IF entry IS NOT NULL THEN RETURN entry; END IF;
  IF s.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF s.total_cents <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(s.owner_id::text || ':' || env, 0));
  SELECT * INTO last FROM public.wallet_ledger WHERE user_id = s.owner_id AND environment = env ORDER BY created_at DESC, id DESC LIMIT 1;
  new_real := coalesce(last.real_balance_after_cents, 0) - s.total_cents;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (s.owner_id, key, 'purchase', -s.total_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Proxy PX-' || lpad(s.number::text, 6, '0'), 'proxy_fulfillment', fid, '{}'::jsonb, env)
  RETURNING id INTO entry;
  UPDATE public.proxy_fulfillments SET state = 'payment_confirmed', payment_method = 'wallet', payment_reference = entry::text, updated_at = now() WHERE id = fid AND state = 'awaiting_payment';
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, actor_user_id, reason) VALUES (fid, 'awaiting_payment', 'payment_confirmed', p_user, 'wallet:' || entry);
  UPDATE public.proxy_subscriptions SET status = 'provisioning', payment_method = 'wallet' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description, actor_user_id)
  VALUES (s.id, 'paid', 'awaiting_payment', 'provisioning', 'Pago com saldo da conta.', p_user);
  RETURN entry;
END $$;
REVOKE ALL ON FUNCTION public.proxy_customer_pay_wallet_service(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_customer_pay_wallet_service(uuid, uuid) TO service_role;