CREATE OR REPLACE FUNCTION public.reserve_inventory_items_service(p_product_id integer, p_quantity integer, p_order_id uuid, p_minutes integer DEFAULT 20)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_ids uuid[]; v_count integer; v_expires timestamptz := now() + make_interval(mins => greatest(p_minutes, 1));
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  SELECT array_agg(id) INTO v_ids FROM (
    SELECT i.id FROM public.inventory_items i
    JOIN public.inventory_batches b ON b.id = i.batch_id AND b.status = 'active'
    WHERE i.product_id = p_product_id AND i.status = 'available'
    ORDER BY i.created_at
    FOR UPDATE OF i SKIP LOCKED
    LIMIT p_quantity
  ) s;
  v_count := coalesce(array_length(v_ids, 1), 0);
  IF v_count < p_quantity THEN RAISE EXCEPTION 'Estoque insuficiente para o produto %', p_product_id; END IF;
  UPDATE public.inventory_items SET status = 'reserved', reserved_until = v_expires WHERE id = ANY(v_ids);
  INSERT INTO public.inventory_reservations (inventory_item_id, order_id, status, expires_at)
  SELECT unnest(v_ids), p_order_id, 'active', v_expires
  ON CONFLICT (inventory_item_id) DO UPDATE SET order_id = excluded.order_id, status = 'active', expires_at = excluded.expires_at;
  INSERT INTO public.inventory_movements (inventory_item_id, product_id, batch_id, from_status, to_status, order_id, reason)
  SELECT i.id, i.product_id, i.batch_id, 'available', 'reserved', p_order_id, 'reserva automática'
  FROM public.inventory_items i WHERE i.id = ANY(v_ids);
  RETURN v_count;
END; $function$;

CREATE OR REPLACE FUNCTION public.sync_product_stock_from_inventory()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE pid integer := coalesce(NEW.product_id, OLD.product_id);
BEGIN
  UPDATE public.products p SET stock = (
    SELECT count(*) FROM public.inventory_items i
    JOIN public.inventory_batches b ON b.id = i.batch_id AND b.status = 'active'
    WHERE i.product_id = pid AND i.status = 'available')
   WHERE p.id = pid AND p.delivery_type = 'digital_stock';
  RETURN NULL;
END $function$;

DROP TRIGGER IF EXISTS inventory_batches_sync_stock ON public.inventory_batches;
CREATE TRIGGER inventory_batches_sync_stock AFTER UPDATE OF status ON public.inventory_batches
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.sync_product_stock_from_inventory();