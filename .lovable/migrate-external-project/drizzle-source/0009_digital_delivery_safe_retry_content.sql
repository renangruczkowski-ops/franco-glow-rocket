CREATE OR REPLACE FUNCTION public.digital_delivery_complete(p jsonb, q integer) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 SELECT coalesce(q > 0 AND public.digital_delivery_value(p) IS NOT NULL AND CASE WHEN q=1 THEN true WHEN jsonb_typeof(p->'units')='array' THEN jsonb_array_length(p->'units')=q AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p->'units') u WHERE public.digital_delivery_value(u) IS NULL) ELSE false END,false)
$$;
REVOKE ALL ON FUNCTION public.digital_delivery_complete(jsonb,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.digital_delivery_complete(jsonb,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.deliver_inventory_item_service(p_order_item_id uuid,p_environment text DEFAULT 'production') RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE oi public.order_items%ROWTYPE; o public.orders%ROWTYPE; d public.order_item_deliveries%ROWTYPE; ids uuid[]; u record; units jsonb := '[]'; text_value text := ''; result_id uuid; sb boolean;
BEGIN
 SELECT * INTO oi FROM public.order_items WHERE id=p_order_item_id;
 SELECT * INTO o FROM public.orders WHERE id=oi.order_id FOR UPDATE;
 IF o.id IS NULL THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 IF o.environment IS DISTINCT FROM p_environment OR o.payment_status<>'confirmed' OR o.status IN ('cancelled','refunded','charged_back') THEN RETURN NULL; END IF;
 SELECT * INTO d FROM public.order_item_deliveries WHERE order_item_id=oi.id FOR UPDATE;
 IF d.status='delivered' THEN
   IF d.environment=o.environment AND public.digital_delivery_complete(d.secure_payload,oi.quantity) THEN RETURN d.id; END IF;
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