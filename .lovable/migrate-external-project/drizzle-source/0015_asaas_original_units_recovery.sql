CREATE OR REPLACE FUNCTION public.asaas_hold_payment_review_service(p_order_id uuid,p_reference text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF o.id IS NULL OR o.created_at < '2026-10-09T18:30:00Z'::timestamptz OR o.environment <> 'production' THEN RETURN 'skipped'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=o.id AND external_reference=p_reference AND external_reference LIKE 'asaas-prd:%' AND environment=o.environment) THEN RETURN 'skipped'; END IF;
 UPDATE public.payment_attempts SET failure_reason='Asaas: pagamento sem prova temporal suficiente; revisão manual com reservas preservadas.' WHERE order_id=o.id AND external_reference=p_reference;
 UPDATE public.inventory_reservations SET expires_at='infinity'::timestamptz WHERE order_id=o.id AND status='active';
 IF NOT EXISTS(SELECT 1 FROM public.order_events WHERE order_id=o.id AND event_type='asaas_payment_review') THEN
 INSERT INTO public.order_events(order_id,event_type,description) VALUES(o.id,'asaas_payment_review','Pagamento Asaas exige revisão; nenhuma entrega nem liberação de unidades.');
 END IF;
 RETURN 'manual_review';
END $$;
REVOKE ALL ON FUNCTION public.asaas_hold_payment_review_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_hold_payment_review_service(uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.asaas_retry_digital_delivery_service(p_order_id uuid,p_reference text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o public.orders%ROWTYPE; i record;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF o.id IS NULL OR o.created_at < '2026-10-09T18:30:00Z'::timestamptz OR o.environment <> 'production' THEN RETURN 'historical_skipped'; END IF;
 IF o.payment_status IS DISTINCT FROM 'confirmed' OR o.status NOT IN ('paid','processing','awaiting_delivery','delivered') THEN RETURN 'skipped'; END IF;
 IF p_reference NOT LIKE 'asaas-prd:%' OR NOT EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=o.id AND external_reference=p_reference AND status='confirmed' AND environment=o.environment AND failure_reason IS NULL) THEN RETURN 'skipped'; END IF;
 UPDATE public.inventory_reservations SET expires_at='infinity'::timestamptz WHERE order_id=o.id AND status='active';
 FOR i IN SELECT oi.id FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.delivery_type='digital_stock' LOOP
 PERFORM public.deliver_inventory_item_service(i.id,o.environment);
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.delivery_type IS DISTINCT FROM 'digital_stock') THEN RETURN 'manual_preserved'; END IF;
 IF EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id WHERE oi.order_id=o.id AND (d.id IS NULL OR d.status IS DISTINCT FROM 'delivered' OR d.environment IS DISTINCT FROM o.environment OR NOT public.digital_delivery_complete(d.secure_payload,oi.quantity) OR NOT EXISTS(SELECT 1 FROM public.inventory_items u WHERE u.id=d.inventory_item_id AND u.sold_order_item_id=oi.id AND u.status='sold') OR (SELECT count(*) FROM public.inventory_items u JOIN public.inventory_batches b ON b.id=u.batch_id WHERE u.sold_order_item_id=oi.id AND u.status='sold' AND u.product_id=oi.product_id AND b.product_id=oi.product_id AND b.environment=o.environment) <> oi.quantity)) THEN
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=o.id;
 RETURN 'awaiting_delivery'; END IF;
 UPDATE public.orders SET status='completed' WHERE id=o.id;
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(o.id,'completed',o.status,'completed','Asaas: conteúdo digital completo, unidades originais; conclusão automática.');
 RETURN 'completed';
END $$;
REVOKE ALL ON FUNCTION public.asaas_retry_digital_delivery_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_retry_digital_delivery_service(uuid,text) TO service_role;