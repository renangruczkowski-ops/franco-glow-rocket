CREATE OR REPLACE FUNCTION public.digital_delivery_value(p jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
SELECT CASE WHEN jsonb_typeof(p->'value')='string' AND btrim(p->>'value')<>'' THEN p->>'value' WHEN NOT p ? 'value' AND jsonb_typeof(p->'credencial')='string' AND btrim(p->>'credencial')<>'' THEN p->>'credencial' ELSE NULL END
$$;
REVOKE ALL ON FUNCTION public.digital_delivery_value(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.digital_delivery_value(jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.deliver_inventory_item_service(p_order_item_id uuid,p_environment text DEFAULT 'production') RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE oi public.order_items%ROWTYPE; o public.orders%ROWTYPE; d public.order_item_deliveries%ROWTYPE; ids uuid[]; u record; units jsonb := '[]'; text_value text := ''; result_id uuid; sb boolean;
BEGIN
 SELECT * INTO oi FROM public.order_items WHERE id=p_order_item_id;
 SELECT * INTO o FROM public.orders WHERE id=oi.order_id FOR UPDATE;
 IF o.id IS NULL THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 IF o.environment IS DISTINCT FROM p_environment OR o.payment_status<>'confirmed' OR o.status IN ('cancelled','refunded','charged_back') THEN RETURN NULL; END IF;
 SELECT * INTO d FROM public.order_item_deliveries WHERE order_item_id=oi.id FOR UPDATE;
 IF d.status='delivered' THEN
   IF d.environment=o.environment AND public.digital_delivery_value(d.secure_payload) IS NOT NULL AND (oi.quantity=1 OR jsonb_array_length(d.secure_payload->'units')=oi.quantity) THEN RETURN d.id; END IF;
   RETURN NULL;
 END IF;
 SELECT is_sandbox INTO sb FROM public.products WHERE id=oi.product_id;
 IF coalesce(sb,false) IS DISTINCT FROM (o.environment='sandbox') THEN RETURN NULL; END IF;
 SELECT array_agg(id) INTO ids FROM (
 SELECT i.id FROM public.inventory_items i JOIN public.inventory_batches b ON b.id=i.batch_id JOIN public.inventory_reservations r ON r.inventory_item_id=i.id
 WHERE r.order_id=o.id AND r.status='active' AND i.status='reserved' AND i.product_id=oi.product_id AND b.product_id=oi.product_id AND b.environment=o.environment
 ORDER BY i.created_at,i.id FOR UPDATE OF i,r LIMIT oi.quantity
 ) selected;
 IF coalesce(cardinality(ids),0)<>oi.quantity THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.inventory_items WHERE id=ANY(ids) AND public.digital_delivery_value(secret_payload) IS NULL) THEN RETURN NULL; END IF;
 FOR u IN SELECT * FROM public.inventory_items WHERE id=ANY(ids) ORDER BY created_at,id LOOP
   units:=units||jsonb_build_array(jsonb_build_object('inventory_item_id',u.id,'value',public.digital_delivery_value(u.secret_payload)));
   text_value:=text_value||CASE WHEN text_value='' THEN '' ELSE E'\n\n' END||public.digital_delivery_value(u.secret_payload);
 END LOOP;
 UPDATE public.inventory_items SET status='sold',sold_order_item_id=oi.id,delivered_at=now(),reserved_until=NULL WHERE id=ANY(ids) AND status='reserved';
 UPDATE public.inventory_reservations SET status='consumed' WHERE inventory_item_id=ANY(ids) AND order_id=o.id AND status='active';
 INSERT INTO public.order_item_deliveries(order_item_id,status,secure_payload,available_at,delivered_at,environment,inventory_item_id)
 VALUES(oi.id,'delivered',jsonb_build_object('value',text_value,'units',units),now(),now(),o.environment,ids[1])
 ON CONFLICT(order_item_id) DO UPDATE SET status=excluded.status,secure_payload=excluded.secure_payload,available_at=excluded.available_at,delivered_at=excluded.delivered_at,environment=excluded.environment,inventory_item_id=excluded.inventory_item_id RETURNING id INTO result_id;
 INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,order_id,reason)
 SELECT i.id,i.product_id,i.batch_id,'reserved','sold',o.id,'entrega do pedido' FROM public.inventory_items i WHERE i.id=ANY(ids);
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.deliver_inventory_item_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_inventory_item_service(uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION private.pix_confirm_order(_order_id uuid, _reference text, _received_cents bigint, _provider_status text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _o public.orders%ROWTYPE; _a public.payment_attempts%ROWTYPE; _item record;
BEGIN
 SELECT * INTO _o FROM public.orders WHERE id=_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 SELECT * INTO _a FROM public.payment_attempts WHERE order_id=_order_id AND external_reference=_reference FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ATTEMPT_NOT_FOUND'; END IF;
 IF _a.environment <> _o.environment THEN RAISE EXCEPTION 'ENVIRONMENT_MISMATCH'; END IF;
 IF _a.status='confirmed' THEN RETURN 'already_confirmed'; END IF;
 IF _received_cents < _a.amount_cents THEN
 UPDATE public.payment_attempts SET failure_reason='Valor recebido menor que o cobrado — revisão manual.' WHERE id=_a.id;
 RETURN 'amount_mismatch';
 END IF;
 UPDATE public.payment_attempts SET status='confirmed', failure_reason=NULL WHERE id=_a.id;
 IF _o.status <> 'awaiting_payment' THEN
 INSERT INTO public.order_events(order_id,event_type,description) VALUES(_order_id,'payment_review','PIX confirmado com pedido em '||_o.status||' — revisão manual.');
 RETURN 'order_not_awaiting';
 END IF;
 UPDATE public.orders SET status='paid', payment_status='confirmed', paid_at=now() WHERE id=_order_id;
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description)
 VALUES(_order_id,'payment_confirmed','awaiting_payment','paid','PIX confirmado ('||_provider_status||').');
 FOR _item IN SELECT oi.id, oi.product_id, oi.quantity FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=_order_id AND p.delivery_type='digital_stock' LOOP
 PERFORM public.deliver_inventory_item_service(_item.id, _o.environment);
 END LOOP;
 IF NOT EXISTS (SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' AND public.digital_delivery_value(d.secure_payload) IS NOT NULL WHERE oi.order_id=_order_id AND d.id IS NULL) THEN
 UPDATE public.orders SET status='delivered' WHERE id=_order_id;
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'delivered','paid','delivered','Entrega automática concluída.');
 RETURN 'delivered';
 END IF;
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=_order_id;
 RETURN 'paid';
END $$;
CREATE OR REPLACE FUNCTION private.create_sandbox_order(_actor uuid, _target uuid, _product_id bigint, _quantity integer, _idempotency_key text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _product public.products%ROWTYPE; _order_id uuid; _item_id uuid; _subtotal bigint; _last public.wallet_ledger%ROWTYPE; _balance bigint;
BEGIN
 IF NOT private.has_admin_access(_actor) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF _quantity<1 OR _quantity>20 THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('sandbox-order:'||_idempotency_key,0));
 SELECT id INTO _order_id FROM public.orders WHERE idempotency_key=_idempotency_key AND environment='sandbox';
 IF _order_id IS NOT NULL THEN RETURN _order_id; END IF;
 SELECT * INTO _product FROM public.products WHERE id=_product_id AND active=true AND archived_at IS NULL AND is_sandbox AND source_type='own' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
 _subtotal := _product.price_cents*_quantity;
 PERFORM pg_advisory_xact_lock(hashtextextended(_target::text||':sandbox',0));
 SELECT * INTO _last FROM public.wallet_ledger WHERE user_id=_target AND environment='sandbox' ORDER BY created_at DESC,id DESC LIMIT 1;
 _balance := coalesce(_last.real_balance_after_cents,0);
 IF _balance < _subtotal THEN RAISE EXCEPTION 'INSUFFICIENT_SANDBOX_BALANCE'; END IF;
 INSERT INTO public.orders(user_id,status,payment_status,subtotal_cents,total_cents,loyalty_eligible_cents,payment_method,paid_at,environment,idempotency_key,benefit_snapshot)
 VALUES(_target,'processing','confirmed',_subtotal,_subtotal,_subtotal,'wallet',now(),'sandbox',_idempotency_key,jsonb_build_object('sandbox',true,'points',_product.points_per_unit*_quantity)) RETURNING id INTO _order_id;
 INSERT INTO public.order_items(order_id,product_id,product_name,product_description,quantity,unit_price_cents,total_cents,eligibility_group)
 VALUES(_order_id,_product.id,_product.name,_product.description,_quantity,_product.price_cents,_subtotal,_product.eligibility_group) RETURNING id INTO _item_id;
 INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,reference_type,reference_id,metadata,environment)
 VALUES(_target,'purchase:'||_idempotency_key,'purchase',-_subtotal,_balance-_subtotal,coalesce(_last.promo_balance_after_cents,0),'Compra sandbox','order',_order_id,jsonb_build_object('sandbox',true),'sandbox');
 IF _product.delivery_type='digital_stock' THEN
 PERFORM public.reserve_inventory_items_service(_product.id,_quantity,_order_id,20);
 IF public.deliver_inventory_item_service(_item_id,'sandbox') IS NOT NULL THEN
 UPDATE public.orders SET status='delivered' WHERE id=_order_id;
 ELSE
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=_order_id;
 END IF;
 ELSE
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=_order_id;
 END IF;
 INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data) VALUES(_actor,'sandbox.order.complete','order',_order_id::text,'Fluxo administrativo sandbox',jsonb_build_object('target_user_id',_target,'product_id',_product_id,'quantity',_quantity));
 RETURN _order_id;
END $$;
REVOKE ALL ON FUNCTION private.create_sandbox_order(uuid,uuid,bigint,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.create_sandbox_order(uuid,uuid,bigint,integer,text) TO service_role;