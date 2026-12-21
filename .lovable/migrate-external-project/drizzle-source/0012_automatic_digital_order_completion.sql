CREATE OR REPLACE FUNCTION public.complete_automatic_digital_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.created_at < '2026-10-09T18:20:17Z'::timestamptz OR NEW.payment_status IS DISTINCT FROM 'confirmed' OR NEW.status NOT IN ('paid','processing','awaiting_delivery','delivered') THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=NEW.id AND external_reference LIKE 'asaas%') THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=NEW.id) OR EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=NEW.id AND p.delivery_type IS DISTINCT FROM 'digital_stock') THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id WHERE oi.order_id=NEW.id AND (d.id IS NULL OR d.status IS DISTINCT FROM 'delivered' OR d.environment IS DISTINCT FROM NEW.environment OR NOT public.digital_delivery_complete(d.secure_payload,oi.quantity) OR d.inventory_item_id IS NULL OR (SELECT count(*) FROM public.inventory_items u JOIN public.inventory_batches b ON b.id=u.batch_id WHERE u.sold_order_item_id=oi.id AND u.status='sold' AND u.product_id=oi.product_id AND b.product_id=oi.product_id AND b.environment=NEW.environment) <> oi.quantity OR NOT EXISTS(SELECT 1 FROM public.inventory_items u WHERE u.id=d.inventory_item_id AND u.sold_order_item_id=oi.id AND u.status='sold'))) THEN
  IF NEW.status='delivered' THEN NEW.status:='awaiting_delivery'; END IF;
  RETURN NEW;
 END IF;
 NEW.status:='completed';
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(NEW.id,'completed',OLD.status,'completed','Entrega digital completa; pedido concluído automaticamente.');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.complete_automatic_digital_order() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_automatic_digital_order() TO service_role;
CREATE TRIGGER orders_complete_automatic_digital BEFORE UPDATE OF status,payment_status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.complete_automatic_digital_order();