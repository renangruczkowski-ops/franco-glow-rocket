
CREATE OR REPLACE FUNCTION public.proxy_fulfillment_open(p_subscription uuid, p_actor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; fid uuid;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription;
  IF s.id IS NULL THEN RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND'; END IF;
  INSERT INTO public.proxy_fulfillments (subscription_id, owner_id, idempotency_key, amount_cents, is_qa)
  VALUES (s.id, s.owner_id, 'proxy-fulfillment:' || s.id, s.total_cents, s.is_qa)
  ON CONFLICT (subscription_id) DO NOTHING RETURNING id INTO fid;
  IF fid IS NULL THEN SELECT id INTO fid FROM public.proxy_fulfillments WHERE subscription_id = s.id; RETURN fid; END IF;
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, actor_user_id, reason) VALUES (fid, NULL, 'awaiting_payment', p_actor, 'open');
  RETURN fid;
END $$;

CREATE OR REPLACE FUNCTION public.proxy_fulfillment_pay_wallet(p_id uuid, p_actor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.proxy_fulfillments%ROWTYPE; last public.wallet_ledger%ROWTYPE; key text; entry uuid; env text := 'sandbox'; new_real bigint;
BEGIN
  SELECT * INTO f FROM public.proxy_fulfillments WHERE id = p_id FOR UPDATE;
  IF f.id IS NULL THEN RAISE EXCEPTION 'FULFILLMENT_NOT_FOUND'; END IF;
  -- Débito real desligado até decisão do proprietário.
  IF NOT f.is_qa THEN RAISE EXCEPTION 'REAL_DEBIT_DISABLED'; END IF;
  key := 'proxy-wallet:' || f.id;
  SELECT id INTO entry FROM public.wallet_ledger WHERE idempotency_key = key;
  IF entry IS NOT NULL THEN RETURN entry; END IF; -- repetição: sem novo débito
  IF f.state <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF f.amount_cents <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(f.owner_id::text || ':' || env, 0));
  SELECT * INTO last FROM public.wallet_ledger WHERE user_id = f.owner_id AND environment = env ORDER BY created_at DESC, id DESC LIMIT 1;
  new_real := coalesce(last.real_balance_after_cents, 0) - f.amount_cents;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (f.owner_id, key, 'purchase', -f.amount_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Proxy (teste)', 'proxy_fulfillment', f.id, jsonb_build_object('sandbox', true), env)
  RETURNING id INTO entry;
  UPDATE public.proxy_fulfillments SET state = 'payment_confirmed', payment_method = 'wallet', payment_reference = entry::text, updated_at = now() WHERE id = f.id;
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, actor_user_id, reason) VALUES (f.id, 'awaiting_payment', 'payment_confirmed', p_actor, 'wallet:' || entry);
  RETURN entry;
END $$;

REVOKE ALL ON FUNCTION public.proxy_fulfillment_open(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.proxy_fulfillment_pay_wallet(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_open(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_pay_wallet(uuid, uuid) TO service_role;
