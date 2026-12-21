CREATE OR REPLACE FUNCTION public.proxy_pix_cancel_service(p_subscription uuid, p_reference text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; f public.proxy_fulfillments%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id = p_subscription FOR UPDATE;
  IF s.id IS NULL OR f.id IS NULL OR f.payment_reference IS DISTINCT FROM p_reference THEN RETURN 'not_found'; END IF;
  IF f.state <> 'awaiting_payment' THEN RETURN 'skipped'; END IF;
  UPDATE public.proxy_fulfillments SET last_error_code = 'pix_expired', last_error = left(coalesce(p_reason, 'PIX vencido'), 200), updated_at = now() WHERE id = f.id;
  IF s.status <> 'awaiting_payment' THEN RETURN 'skipped'; END IF;
  UPDATE public.proxy_subscriptions SET status = 'cancelled' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description)
  VALUES (s.id, 'cancelled', 'awaiting_payment', 'cancelled', left(coalesce(p_reason, 'PIX vencido'), 200));
  RETURN 'cancelled';
END $$;
REVOKE ALL ON FUNCTION public.proxy_pix_cancel_service(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_pix_cancel_service(uuid, text, text) TO service_role;