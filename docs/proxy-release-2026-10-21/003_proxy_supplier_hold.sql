-- CANDIDATE ONLY: never apply without separate owner authorization.
-- Supplier hold enforced inside proxy_fulfillment_claim, which BOTH the published code and the
-- candidate call before any POST /orders. Payments keep being confirmed; no purchase starts while held.
-- Three separate decisions: hold on/off (new purchases) and queue release (orders created before reopen).
DROP TABLE IF EXISTS public.proxy_supplier_hold CASCADE;
CREATE TABLE public.proxy_supplier_hold (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  held boolean NOT NULL DEFAULT false,
  reopened_at timestamptz,
  queue_released_at timestamptz,
  reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.proxy_supplier_hold TO service_role;
ALTER TABLE public.proxy_supplier_hold ENABLE ROW LEVEL SECURITY;
INSERT INTO public.proxy_supplier_hold(id) VALUES (true);

CREATE OR REPLACE FUNCTION public.proxy_fulfillment_claim(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; h public.proxy_supplier_hold%ROWTYPE; f_created timestamptz; why text;
BEGIN
  SELECT * INTO h FROM public.proxy_supplier_hold WHERE id FOR SHARE;
  SELECT created_at INTO f_created FROM public.proxy_fulfillments WHERE id=p_id;
  IF NOT FOUND OR h.held IS NULL OR h.held THEN why := 'supplier_hold';
  ELSIF h.reopened_at IS NOT NULL AND f_created < h.reopened_at
    AND (h.queue_released_at IS NULL OR h.queue_released_at < h.reopened_at) THEN why := 'queue_hold';
  END IF;
  IF why IS NOT NULL THEN
    UPDATE public.proxy_fulfillments SET state='payment_confirmed', updated_at=now(),
      last_error_code=why, last_error='Compra no fornecedor aguardando autorização; pedido mantido na fila.'
      WHERE id=p_id AND state='purchase_authorized' AND attempt_count=0 AND supplier_order_uuid IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n=1 THEN
      INSERT INTO public.proxy_fulfillment_events(fulfillment_id,from_state,to_state,reason)
        VALUES(p_id,'purchase_authorized','payment_confirmed',why);
    END IF;
    RETURN false;
  END IF;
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

-- Hold on: blocks every purchase. Hold off: only orders created after this moment may buy;
-- earlier orders (the queue) stay blocked until proxy_supplier_queue_release. Returns in-flight count.
CREATE OR REPLACE FUNCTION public.proxy_supplier_hold_set(p_held boolean, p_reason text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inflight int;
BEGIN
  UPDATE public.proxy_supplier_hold SET held=p_held, reason=p_reason, updated_at=now(),
    reopened_at=CASE WHEN p_held THEN reopened_at ELSE clock_timestamp() END WHERE id;
  SELECT count(*) INTO inflight FROM public.proxy_fulfillments WHERE NOT is_qa AND state='purchase_in_flight';
  RETURN inflight;
END $$;
CREATE OR REPLACE FUNCTION public.proxy_supplier_queue_release(p_reason text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE h public.proxy_supplier_hold%ROWTYPE; queued int;
BEGIN
  SELECT * INTO h FROM public.proxy_supplier_hold WHERE id FOR UPDATE;
  IF h.held OR h.reopened_at IS NULL THEN RAISE EXCEPTION 'HOLD_STILL_ACTIVE'; END IF;
  UPDATE public.proxy_supplier_hold SET queue_released_at=clock_timestamp(), reason=p_reason, updated_at=now() WHERE id;
  SELECT count(*) INTO queued FROM public.proxy_fulfillments WHERE NOT is_qa AND state='payment_confirmed'
    AND attempt_count=0 AND supplier_order_uuid IS NULL AND created_at < h.reopened_at;
  RETURN queued;
END $$;
REVOKE ALL ON FUNCTION public.proxy_supplier_hold_set(boolean,text), public.proxy_supplier_queue_release(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_supplier_hold_set(boolean,text), public.proxy_supplier_queue_release(text) TO service_role;

-- Guarda da renovação: renew/auto-renew não passam por proxy_fulfillment_claim (não têm fulfillment),
-- então o cliente de escritas consulta esta função antes de POST /orders/{uuid}/renew|auto-renew.
-- Linha ausente = trava não instalada → false (compatível com o banco anterior a esta migração).
CREATE OR REPLACE FUNCTION public.proxy_supplier_hold_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT held FROM public.proxy_supplier_hold WHERE id), false)
$$;
REVOKE ALL ON FUNCTION public.proxy_supplier_hold_active() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_supplier_hold_active() TO service_role;
