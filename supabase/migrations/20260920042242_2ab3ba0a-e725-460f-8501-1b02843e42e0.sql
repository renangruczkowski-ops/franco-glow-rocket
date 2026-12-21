ALTER TABLE public.inventory_items DROP CONSTRAINT IF EXISTS inventory_items_status_check;
ALTER TABLE public.inventory_items ADD CONSTRAINT inventory_items_status_check CHECK (status = ANY (ARRAY['available','reserved','sold','disabled','invalid','blocked','refunded']));

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  product_id integer not null references public.products(id),
  batch_id uuid references public.inventory_batches(id),
  from_status text,
  to_status text not null,
  order_id uuid references public.orders(id),
  actor_user_id uuid,
  reason text,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS inventory_movements_item_idx ON public.inventory_movements(inventory_item_id, created_at desc);
CREATE INDEX IF NOT EXISTS inventory_movements_product_idx ON public.inventory_movements(product_id, created_at desc);
GRANT ALL ON public.inventory_movements TO service_role;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Inventory movements denied to clients" ON public.inventory_movements FOR SELECT TO authenticated USING (false);

CREATE OR REPLACE FUNCTION public.reserve_inventory_items_service(p_product_id integer, p_quantity integer, p_order_id uuid, p_minutes integer DEFAULT 20)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ids uuid[]; v_count integer; v_expires timestamptz := now() + make_interval(mins => greatest(p_minutes, 1));
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  SELECT array_agg(id) INTO v_ids FROM (
    SELECT id FROM public.inventory_items
    WHERE product_id = p_product_id AND status = 'available'
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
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
END; $$;
REVOKE ALL ON FUNCTION public.reserve_inventory_items_service(integer, integer, uuid, integer) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.expire_inventory_reservations_service()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ids uuid[]; 
BEGIN
  SELECT array_agg(inventory_item_id) INTO v_ids FROM public.inventory_reservations WHERE status = 'active' AND expires_at < now();
  IF v_ids IS NULL THEN RETURN 0; END IF;
  UPDATE public.inventory_reservations SET status = 'expired' WHERE inventory_item_id = ANY(v_ids) AND status = 'active';
  INSERT INTO public.inventory_movements (inventory_item_id, product_id, batch_id, from_status, to_status, reason)
  SELECT i.id, i.product_id, i.batch_id, i.status, 'available', 'reserva expirada'
  FROM public.inventory_items i WHERE i.id = ANY(v_ids) AND i.status = 'reserved';
  UPDATE public.inventory_items SET status = 'available', reserved_until = NULL WHERE id = ANY(v_ids) AND status = 'reserved';
  RETURN coalesce(array_length(v_ids, 1), 0);
END; $$;
REVOKE ALL ON FUNCTION public.expire_inventory_reservations_service() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.deliver_inventory_item_service(p_order_item_id uuid, p_environment text DEFAULT 'production')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_existing uuid; v_item record; v_order uuid; v_product integer; v_delivery uuid;
BEGIN
  SELECT id INTO v_existing FROM public.order_item_deliveries WHERE order_item_id = p_order_item_id AND status = 'delivered';
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;
  SELECT oi.order_id, oi.product_id INTO v_order, v_product FROM public.order_items oi WHERE oi.id = p_order_item_id;
  IF v_order IS NULL THEN RAISE EXCEPTION 'Item de pedido inexistente'; END IF;
  SELECT i.* INTO v_item FROM public.inventory_items i
    JOIN public.inventory_reservations r ON r.inventory_item_id = i.id
   WHERE r.order_id = v_order AND r.status = 'active' AND i.product_id = v_product AND i.status = 'reserved'
   ORDER BY i.created_at FOR UPDATE OF i SKIP LOCKED LIMIT 1;
  IF v_item.id IS NULL THEN RAISE EXCEPTION 'Nenhuma unidade reservada disponível para entrega'; END IF;
  UPDATE public.inventory_items SET status = 'sold', sold_order_item_id = p_order_item_id, delivered_at = now(), reserved_until = NULL WHERE id = v_item.id;
  UPDATE public.inventory_reservations SET status = 'consumed' WHERE inventory_item_id = v_item.id;
  INSERT INTO public.order_item_deliveries (order_item_id, status, delivery_reference, secure_payload, available_at, delivered_at, environment, inventory_item_id)
  VALUES (p_order_item_id, 'delivered', v_item.fingerprint, v_item.secret_payload, now(), now(), p_environment, v_item.id)
  ON CONFLICT (order_item_id) DO UPDATE SET status = 'delivered', delivery_reference = excluded.delivery_reference,
    secure_payload = excluded.secure_payload, available_at = now(), delivered_at = now(), inventory_item_id = excluded.inventory_item_id
  RETURNING id INTO v_delivery;
  INSERT INTO public.inventory_movements (inventory_item_id, product_id, batch_id, from_status, to_status, order_id, reason)
  VALUES (v_item.id, v_item.product_id, v_item.batch_id, 'reserved', 'sold', v_order, 'entrega do pedido');
  RETURN v_delivery;
END; $$;
REVOKE ALL ON FUNCTION public.deliver_inventory_item_service(uuid, text) FROM public, anon, authenticated;

INSERT INTO public.role_permissions (role, permission)
SELECT r::app_role, p FROM (VALUES ('super_admin'),('admin')) AS roles(r), (VALUES ('inventory:reveal')) AS perms(p)
ON CONFLICT DO NOTHING;