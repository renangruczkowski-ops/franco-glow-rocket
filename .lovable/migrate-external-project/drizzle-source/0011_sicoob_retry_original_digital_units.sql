CREATE OR REPLACE FUNCTION public.sicoob_retry_digital_delivery_service(p_order_id uuid,p_reference text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o public.orders%ROWTYPE; i record;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF o.id IS NULL OR o.created_at < '2026-10-09T17:54:43Z'::timestamptz THEN RETURN 'historical_skipped'; END IF;
 IF o.payment_status IS DISTINCT FROM 'confirmed' OR o.status NOT IN ('paid','processing','awaiting_delivery') THEN RETURN 'skipped'; END IF;
 IF p_reference NOT LIKE 'sicoob:%' OR NOT EXISTS(SELECT 1 FROM public.payment_attempts a WHERE a.order_id=o.id AND a.external_reference=p_reference AND a.status='confirmed' AND a.environment=o.environment) THEN RETURN 'skipped'; END IF;
 UPDATE public.inventory_reservations r SET expires_at='infinity'::timestamptz FROM public.inventory_items u,public.inventory_batches b WHERE r.order_id=o.id AND r.status='active' AND u.id=r.inventory_item_id AND u.status='reserved' AND b.id=u.batch_id AND b.environment=o.environment AND EXISTS(SELECT 1 FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND oi.product_id=u.product_id AND p.delivery_type='digital_stock');
 FOR i IN SELECT oi.id FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.delivery_type='digital_stock' LOOP
  PERFORM public.deliver_inventory_item_service(i.id,o.environment);
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id) AND NOT EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' AND d.environment=o.environment AND public.digital_delivery_complete(d.secure_payload,oi.quantity) WHERE oi.order_id=o.id AND d.id IS NULL) THEN
  UPDATE public.orders SET status='delivered' WHERE id=o.id;
  INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(o.id,'delivered',o.status,'delivered','Entrega automática retomada com as unidades originais.');
  RETURN 'delivered';
 END IF;
 RETURN 'awaiting_delivery';
END $$;
REVOKE ALL ON FUNCTION public.sicoob_retry_digital_delivery_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sicoob_retry_digital_delivery_service(uuid,text) TO service_role;