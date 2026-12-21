-- RELEASE CANDIDATE v2: preparation only; NEVER apply without authorization.
-- No migration journal registration and no hosted execution.
-- STAGED ONLY: executed by isolated tests; not applied to hosted production.
-- Durable claim refuses any prior attempt, including a manually reset state.
CREATE OR REPLACE FUNCTION public.proxy_fulfillment_claim(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.proxy_fulfillments SET state='purchase_in_flight', in_flight_since=now(),
    attempt_count=attempt_count+1, updated_at=now()
    WHERE id=p_id AND state='purchase_authorized' AND attempt_count=0 AND supplier_order_uuid IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n=1 THEN
    INSERT INTO public.proxy_fulfillment_events(fulfillment_id,from_state,to_state,reason)
      VALUES(p_id,'purchase_authorized','purchase_in_flight','claim');
  END IF;
  RETURN n=1;
END $$;
REVOKE ALL ON FUNCTION public.proxy_fulfillment_claim(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_claim(uuid) TO service_role;

-- Link operation BEFORE validating or storing credentials; never overwrite an existing operation.
CREATE OR REPLACE FUNCTION public.proxy_delivery_remember(p_subscription uuid, p_supplier_uuid text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.proxy_fulfillments%ROWTYPE; n int;
BEGIN
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id=p_subscription FOR UPDATE;
  IF NOT FOUND OR f.state NOT IN ('purchase_in_flight','indeterminate','manual_review','provisioned')
    OR f.attempt_count < 1 OR coalesce(length(trim(p_supplier_uuid)),0) < 8
    OR (f.supplier_order_uuid IS NOT NULL AND f.supplier_order_uuid <> p_supplier_uuid)
    THEN RAISE EXCEPTION 'INVALID_OPERATION'; END IF;
  UPDATE public.proxy_fulfillments SET supplier_order_uuid=p_supplier_uuid,updated_at=now() WHERE id=f.id;
  UPDATE public.proxy_subscriptions SET external_id=p_supplier_uuid WHERE id=p_subscription
    AND (external_id IS NULL OR external_id=p_supplier_uuid);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'OPERATION_LINK_FAILED'; END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.proxy_delivery_remember(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_delivery_remember(uuid,text) TO service_role;

-- All encrypted rows, status changes and history commit together, or all roll back.
CREATE OR REPLACE FUNCTION public.proxy_delivery_commit(
  p_subscription uuid, p_supplier_uuid text, p_credentials jsonb, p_reason text,
  p_starts_at timestamptz DEFAULT NULL, p_expires_at timestamptz DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.proxy_fulfillments%ROWTYPE; s public.proxy_subscriptions%ROWTYPE;
  expected int; actual int; distinct_ids int; c jsonb;
BEGIN
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id=p_subscription FOR UPDATE;
  IF NOT FOUND OR f.state NOT IN ('purchase_in_flight','indeterminate','manual_review','provisioned')
    OR f.supplier_order_uuid IS DISTINCT FROM p_supplier_uuid OR f.attempt_count < 1
    OR coalesce(length(trim(p_supplier_uuid)),0) < 8
    THEN RAISE EXCEPTION 'INVALID_DELIVERY_STATE'; END IF;
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id=p_subscription FOR UPDATE;
  IF NOT FOUND OR s.owner_id IS DISTINCT FROM f.owner_id THEN RAISE EXCEPTION 'INVALID_OWNER'; END IF;
  expected := (s.plan_snapshot->'config'->>'quantity')::int;
  IF expected IS NULL OR expected<1 OR p_credentials IS NULL OR jsonb_typeof(p_credentials)<>'array'
    OR jsonb_array_length(p_credentials)<>expected THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
  SELECT count(DISTINCT value->>'supplier_proxy_id') INTO distinct_ids FROM jsonb_array_elements(p_credentials);
  IF distinct_ids<>expected THEN RAISE EXCEPTION 'DUPLICATE_PROXY'; END IF;
  FOR c IN SELECT value FROM jsonb_array_elements(p_credentials) LOOP
    IF coalesce(length(trim(c->>'supplier_proxy_id')),0)=0
      OR coalesce(length(c->>'ciphertext'),0)=0 OR coalesce(length(c->>'iv'),0)=0
      THEN RAISE EXCEPTION 'INVALID_CREDENTIAL'; END IF;
    INSERT INTO public.proxy_credentials(subscription_id,owner_id,supplier_proxy_id,ciphertext,iv,key_version)
      VALUES(s.id,s.owner_id,c->>'supplier_proxy_id',c->>'ciphertext',c->>'iv',1)
      ON CONFLICT(subscription_id,supplier_proxy_id) DO UPDATE SET
        owner_id=EXCLUDED.owner_id,ciphertext=EXCLUDED.ciphertext,iv=EXCLUDED.iv,key_version=1;
  END LOOP;
  SELECT count(*) INTO actual FROM public.proxy_credentials WHERE subscription_id=s.id AND owner_id=s.owner_id;
  IF actual<>expected THEN RAISE EXCEPTION 'STORED_QUANTITY_MISMATCH'; END IF;
  UPDATE public.proxy_subscriptions SET status='active',operational_quantity=expected,
    last_sync_at=now(),sync_error=NULL,cycle_start=coalesce(p_starts_at,cycle_start),
    cycle_end=coalesce(p_expires_at,cycle_end) WHERE id=s.id;
  UPDATE public.proxy_fulfillments SET state='provisioned',last_error=NULL,last_error_code=NULL,updated_at=now() WHERE id=f.id;
  IF f.state<>'provisioned' THEN
    INSERT INTO public.proxy_fulfillment_events(fulfillment_id,from_state,to_state,reason)
      VALUES(f.id,f.state,'provisioned',p_reason);
    INSERT INTO public.proxy_subscription_events(subscription_id,event_type,from_status,to_status,description)
      VALUES(s.id,'supplier_sync',s.status,'active',p_reason);
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.proxy_delivery_commit(uuid,text,jsonb,text,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_delivery_commit(uuid,text,jsonb,text,timestamptz,timestamptz) TO service_role;

-- Lifecycle-only sync for already committed deliveries: never changes credentials or fulfillment.
CREATE OR REPLACE FUNCTION public.proxy_lifecycle_sync(
  p_subscription uuid, p_supplier_uuid text, p_status text,
  p_starts_at timestamptz DEFAULT NULL, p_expires_at timestamptz DEFAULT NULL
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.proxy_fulfillments%ROWTYPE; s public.proxy_subscriptions%ROWTYPE; mapped text;
BEGIN
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id=p_subscription FOR UPDATE;
  IF NOT FOUND OR f.state<>'provisioned' OR f.supplier_order_uuid IS DISTINCT FROM p_supplier_uuid
    OR p_supplier_uuid IS NULL THEN RAISE EXCEPTION 'INVALID_LIFECYCLE_STATE'; END IF;
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id=p_subscription FOR UPDATE;
  IF NOT FOUND OR s.owner_id IS DISTINCT FROM f.owner_id OR s.external_id IS DISTINCT FROM p_supplier_uuid
    THEN RAISE EXCEPTION 'INVALID_OPERATION'; END IF;
  mapped := CASE p_status WHEN 'active' THEN 'active' WHEN 'pending_renewal' THEN 'renewal_window'
    WHEN 'expired' THEN 'expired' WHEN 'cancelled' THEN 'cancelled' END;
  IF mapped IS NULL THEN RAISE EXCEPTION 'UNKNOWN_LIFECYCLE_STATUS'; END IF;
  IF NOT isfinite(coalesce(p_starts_at,s.cycle_start)) OR NOT isfinite(coalesce(p_expires_at,s.cycle_end))
    OR coalesce(p_expires_at,s.cycle_end)<coalesce(p_starts_at,s.cycle_start)
    THEN RAISE EXCEPTION 'INVALID_VALIDITY'; END IF;
  UPDATE public.proxy_subscriptions SET status=mapped,last_sync_at=now(),sync_error=NULL,
    cycle_start=coalesce(p_starts_at,cycle_start),cycle_end=coalesce(p_expires_at,cycle_end) WHERE id=s.id;
  IF s.status IS DISTINCT FROM mapped THEN
    INSERT INTO public.proxy_subscription_events(subscription_id,event_type,from_status,to_status,description)
      VALUES(s.id,'supplier_sync',s.status,mapped,'Status e validade por consulta; acessos preservados.');
  END IF;
  RETURN mapped;
END $$;
REVOKE ALL ON FUNCTION public.proxy_lifecycle_sync(uuid,text,text,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_lifecycle_sync(uuid,text,text,timestamptz,timestamptz) TO service_role;