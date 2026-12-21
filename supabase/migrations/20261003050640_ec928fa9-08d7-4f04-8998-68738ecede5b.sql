CREATE OR REPLACE FUNCTION private.pix_create_test_order(_actor uuid, _target uuid, _product_id bigint, _idempotency_key text, _provider text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _p public.products%ROWTYPE; _order uuid;
BEGIN
  IF NOT private.has_admin_access(_actor) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT id INTO _order FROM public.orders WHERE idempotency_key=_idempotency_key AND environment='sandbox';
  IF _order IS NOT NULL THEN RETURN _order; END IF;
  SELECT * INTO _p FROM public.products WHERE id=_product_id AND active AND archived_at IS NULL AND delivery_type='digital_stock' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  IF _p.name NOT LIKE '[TESTE]%' THEN RAISE EXCEPTION 'ONLY_TEST_PRODUCTS'; END IF;
  INSERT INTO public.orders(user_id,status,payment_status,subtotal_cents,total_cents,loyalty_eligible_cents,payment_method,environment,idempotency_key,benefit_snapshot)
  VALUES(_target,'awaiting_payment','pending',_p.price_cents,_p.price_cents,0,'pix','sandbox',_idempotency_key,jsonb_build_object('sandbox',true,'provider',_provider))
  RETURNING id INTO _order;
  INSERT INTO public.order_items(order_id,product_id,product_name,product_description,quantity,unit_price_cents,total_cents,eligibility_group)
  VALUES(_order,_p.id,_p.name,_p.description,1,_p.price_cents,_p.price_cents,_p.eligibility_group);
  PERFORM public.reserve_inventory_items_service(_p.id::integer,1,_order,60);
  INSERT INTO public.order_events(order_id,event_type,to_status,description) VALUES(_order,'created','awaiting_payment','Pedido de teste PIX ('||_provider||', sandbox).');
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data)
  VALUES(_actor,'pix.test_order.create','order',_order::text,'Teste PIX sandbox',jsonb_build_object('target',_target,'product',_product_id,'provider',_provider));
  RETURN _order;
END $$;

CREATE OR REPLACE FUNCTION private.pix_confirm_order(_order_id uuid, _reference text, _received_cents bigint, _provider_status text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _o public.orders%ROWTYPE; _a public.payment_attempts%ROWTYPE; _item record;
BEGIN
  SELECT * INTO _o FROM public.orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  SELECT * INTO _a FROM public.payment_attempts WHERE order_id=_order_id AND external_reference=_reference FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ATTEMPT_NOT_FOUND'; END IF;
  IF _a.status='confirmed' THEN RETURN 'already_confirmed'; END IF;
  IF _received_cents < _a.amount_cents THEN
    UPDATE public.payment_attempts SET failure_reason='Valor recebido menor que o cobrado — revisão manual.' WHERE id=_a.id;
    RETURN 'amount_mismatch';
  END IF;
  UPDATE public.payment_attempts SET status='confirmed', failure_reason=NULL WHERE id=_a.id;
  IF _o.status <> 'awaiting_payment' THEN RETURN 'order_not_awaiting'; END IF;
  UPDATE public.orders SET status='paid', payment_status='confirmed', paid_at=now() WHERE id=_order_id;
  INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description)
  VALUES(_order_id,'payment_confirmed','awaiting_payment','paid','PIX confirmado ('||_provider_status||').');
  FOR _item IN SELECT oi.id FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=_order_id AND p.delivery_type='digital_stock' LOOP
    PERFORM public.deliver_inventory_item_service(_item.id, _o.environment);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' WHERE oi.order_id=_order_id AND d.id IS NULL) THEN
    UPDATE public.orders SET status='delivered' WHERE id=_order_id;
    INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'delivered','paid','delivered','Entrega automática concluída.');
    RETURN 'delivered';
  END IF;
  RETURN 'paid';
END $$;

CREATE OR REPLACE FUNCTION public.pix_create_test_order_service(_actor uuid,_target uuid,_product_id bigint,_idempotency_key text,_provider text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public,private,pg_temp AS $$ SELECT private.pix_create_test_order(_actor,_target,_product_id,_idempotency_key,_provider) $$;
CREATE OR REPLACE FUNCTION public.pix_confirm_order_service(_order_id uuid,_reference text,_received_cents bigint,_provider_status text)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=public,private,pg_temp AS $$ SELECT private.pix_confirm_order(_order_id,_reference,_received_cents,_provider_status) $$;

REVOKE ALL ON FUNCTION private.pix_create_test_order(uuid,uuid,bigint,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.pix_confirm_order(uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pix_create_test_order_service(uuid,uuid,bigint,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pix_confirm_order_service(uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.pix_create_test_order(uuid,uuid,bigint,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION private.pix_confirm_order(uuid,text,bigint,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pix_create_test_order_service(uuid,uuid,bigint,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pix_confirm_order_service(uuid,text,bigint,text) TO service_role;