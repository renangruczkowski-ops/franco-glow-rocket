CREATE OR REPLACE FUNCTION public.complete_automatic_digital_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.created_at < '2026-10-09T18:20:17Z'::timestamptz OR NEW.payment_status IS DISTINCT FROM 'confirmed' OR NEW.status NOT IN ('paid','processing','awaiting_delivery','delivered') THEN RETURN NEW; END IF;
 -- Asaas: conclui só com tentativa Asaas confirmada e sem revisão de pagamento pendente; a entrega completa abaixo continua obrigatória.
 IF EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=NEW.id AND external_reference LIKE 'asaas%') AND (
   NOT EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=NEW.id AND external_reference LIKE 'asaas%' AND status='confirmed' AND environment=NEW.environment)
   OR EXISTS(SELECT 1 FROM public.order_events WHERE order_id=NEW.id AND event_type='asaas_payment_review')) THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=NEW.id) OR EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=NEW.id AND p.delivery_type IS DISTINCT FROM 'digital_stock') THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id WHERE oi.order_id=NEW.id AND (d.id IS NULL OR d.status IS DISTINCT FROM 'delivered' OR d.environment IS DISTINCT FROM NEW.environment OR NOT public.digital_delivery_complete(d.secure_payload,oi.quantity) OR d.inventory_item_id IS NULL OR (SELECT count(*) FROM public.inventory_items u JOIN public.inventory_batches b ON b.id=u.batch_id WHERE u.sold_order_item_id=oi.id AND u.status='sold' AND u.product_id=oi.product_id AND b.product_id=oi.product_id AND b.environment=NEW.environment) <> oi.quantity OR NOT EXISTS(SELECT 1 FROM public.inventory_items u WHERE u.id=d.inventory_item_id AND u.sold_order_item_id=oi.id AND u.status='sold'))) THEN
  IF NEW.status='delivered' THEN NEW.status:='awaiting_delivery'; END IF;
  RETURN NEW;
 END IF;
 NEW.status:='completed';
 IF OLD.status IS DISTINCT FROM 'completed' THEN
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(NEW.id,'completed',OLD.status,'completed','Entrega digital completa; pedido concluído automaticamente.');
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.refresh_automatic_digital_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 -- A regra de quem pode concluir (inclusive Asaas) fica toda em complete_automatic_digital_order.
 UPDATE public.orders o SET status=o.status FROM public.order_items oi WHERE oi.id=NEW.order_item_id AND o.id=oi.order_id AND o.created_at >= '2026-10-09T18:20:17Z'::timestamptz AND o.payment_status='confirmed' AND o.status IN ('paid','processing','awaiting_delivery');
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.notify_order_delivered() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 -- Avisa uma única vez por pedido, ao entregar ou ao concluir automaticamente.
 IF NEW.status IN ('delivered','completed') AND OLD.status IS DISTINCT FROM NEW.status AND OLD.status NOT IN ('delivered','completed') AND NEW.user_id IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=NEW.user_id AND kind='order_delivered' AND link='/dashboard/ativos?pedido=' || NEW.id) THEN
   INSERT INTO public.notifications (user_id, title, body, kind, link)
   VALUES (NEW.user_id, 'Seu produto chegou!', 'Pedido #' || coalesce(NEW.order_number::text, left(NEW.id::text, 8)) || ' foi pago e entregue. Clique para ver seus produtos.', 'order_delivered', '/dashboard/ativos?pedido=' || NEW.id);
 END IF;
 RETURN NEW;
END $$;