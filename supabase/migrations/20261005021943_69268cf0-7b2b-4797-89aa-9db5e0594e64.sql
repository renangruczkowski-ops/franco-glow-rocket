CREATE OR REPLACE FUNCTION public.sync_product_stock_from_inventory()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid integer := coalesce(NEW.product_id, OLD.product_id);
BEGIN
  UPDATE public.products p SET stock = (SELECT count(*) FROM public.inventory_items i WHERE i.product_id = pid AND i.status = 'available')
   WHERE p.id = pid AND p.delivery_type = 'digital_stock';
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_product_stock_from_inventory() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER inventory_items_sync_stock AFTER INSERT OR UPDATE OF status OR DELETE ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION public.sync_product_stock_from_inventory();

CREATE OR REPLACE FUNCTION public.notify_order_delivered()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' AND NEW.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, kind, link)
    VALUES (NEW.user_id, 'Seu produto chegou!', 'Pedido #' || coalesce(NEW.order_number::text, left(NEW.id::text, 8)) || ' foi pago e entregue. Clique para ver seus produtos.', 'order_delivered', '/dashboard/ativos?pedido=' || NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.notify_order_delivered() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_notify_delivered AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.notify_order_delivered();

UPDATE public.products p SET stock = (SELECT count(*) FROM public.inventory_items i WHERE i.product_id = p.id AND i.status = 'available')
 WHERE p.delivery_type = 'digital_stock' AND EXISTS (SELECT 1 FROM public.inventory_items i WHERE i.product_id = p.id);