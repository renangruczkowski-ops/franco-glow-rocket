CREATE OR REPLACE FUNCTION private.qa_customer_test_order(_user uuid, _product_id bigint, _idempotency_key text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _p public.products%ROWTYPE; _order uuid;
BEGIN
  SELECT id INTO _order FROM public.orders WHERE idempotency_key=_idempotency_key AND environment='sandbox' AND user_id=_user;
  IF _order IS NOT NULL THEN RETURN _order; END IF;
  SELECT * INTO _p FROM public.products WHERE id=_product_id AND active AND visible AND archived_at IS NULL AND delivery_type='digital_stock' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  IF _p.name NOT LIKE '[TESTE]%' THEN RAISE EXCEPTION 'ONLY_TEST_PRODUCTS'; END IF;
  INSERT INTO public.orders(user_id,status,payment_status,subtotal_cents,total_cents,loyalty_eligible_cents,payment_method,environment,idempotency_key,benefit_snapshot)
  VALUES(_user,'awaiting_payment','pending',_p.price_cents,_p.price_cents,0,'pix','sandbox',_idempotency_key,jsonb_build_object('sandbox',true,'provider','qa'))
  RETURNING id INTO _order;
  INSERT INTO public.order_items(order_id,product_id,product_name,product_description,quantity,unit_price_cents,total_cents,eligibility_group)
  VALUES(_order,_p.id,_p.name,_p.description,1,_p.price_cents,_p.price_cents,_p.eligibility_group);
  PERFORM public.reserve_inventory_items_service(_p.id::integer,1,_order,60);
  INSERT INTO public.order_events(order_id,event_type,to_status,description) VALUES(_order,'created','awaiting_payment','Pedido de teste QA do cliente (sem cobrança).');
  INSERT INTO public.payment_attempts(order_id,method,amount_cents,status,external_reference,environment)
  VALUES(_order,'pix',_p.price_cents,'pending','qa:'||_order::text,'sandbox');
  RETURN _order;
END $$;
CREATE OR REPLACE FUNCTION public.qa_customer_test_order_service(_user uuid, _product_id bigint, _idempotency_key text)
RETURNS uuid LANGUAGE sql SET search_path TO 'public','private','pg_temp' AS $$ SELECT private.qa_customer_test_order(_user,_product_id,_idempotency_key) $$;
REVOKE ALL ON FUNCTION private.qa_customer_test_order(uuid,bigint,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.qa_customer_test_order_service(uuid,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.qa_customer_test_order_service(uuid,bigint,text) TO service_role;
GRANT EXECUTE ON FUNCTION private.qa_customer_test_order(uuid,bigint,text) TO service_role;