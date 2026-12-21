CREATE OR REPLACE FUNCTION public.proxy_pix_confirm_service(p_subscription uuid, p_reference text, p_received_cents bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; f public.proxy_fulfillments%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND'; END IF;
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id = s.id FOR UPDATE;
  IF f.id IS NULL OR f.payment_reference IS DISTINCT FROM p_reference THEN RAISE EXCEPTION 'REFERENCE_MISMATCH'; END IF;
  IF f.state <> 'awaiting_payment' THEN RETURN 'already_confirmed'; END IF;
  IF p_received_cents <> s.total_cents THEN RAISE EXCEPTION 'AMOUNT_MISMATCH'; END IF;
  IF s.status = 'cancelled' THEN
    -- pago depois de cancelado: registra para revisão manual, sem entregar automaticamente
    UPDATE public.proxy_fulfillments SET state = 'manual_review', last_error = 'PIX pago após cancelamento', updated_at = now() WHERE id = f.id;
    INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, reason) VALUES (f.id, 'awaiting_payment', 'manual_review', 'pix_after_cancel:' || p_reference);
    RETURN 'manual_review';
  END IF;
  IF s.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  UPDATE public.proxy_fulfillments SET state = 'payment_confirmed', updated_at = now() WHERE id = f.id;
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, reason) VALUES (f.id, 'awaiting_payment', 'payment_confirmed', 'pix:' || p_reference);
  UPDATE public.proxy_subscriptions SET status = 'provisioning', payment_method = 'pix' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description)
  VALUES (s.id, 'paid', 'awaiting_payment', 'provisioning', 'Pago com PIX.');
  RETURN 'confirmed';
END $$;

CREATE OR REPLACE FUNCTION public.proxy_pix_cancel_service(p_subscription uuid, p_reference text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; f public.proxy_fulfillments%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id = p_subscription FOR UPDATE;
  IF s.id IS NULL OR f.id IS NULL OR f.payment_reference IS DISTINCT FROM p_reference THEN RETURN 'not_found'; END IF;
  IF f.state <> 'awaiting_payment' OR s.status <> 'awaiting_payment' THEN RETURN 'skipped'; END IF;
  UPDATE public.proxy_subscriptions SET status = 'cancelled' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description)
  VALUES (s.id, 'cancelled', 'awaiting_payment', 'cancelled', left(coalesce(p_reason, 'PIX vencido'), 200));
  RETURN 'cancelled';
END $$;

REVOKE ALL ON FUNCTION public.proxy_pix_confirm_service(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.proxy_pix_cancel_service(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_pix_confirm_service(uuid, text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.proxy_pix_cancel_service(uuid, text, text) TO service_role;