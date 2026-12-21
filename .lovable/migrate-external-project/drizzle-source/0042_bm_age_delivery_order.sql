CREATE OR REPLACE FUNCTION public.inventory_unit_created_on(p jsonb) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE m text[]; mo int;
BEGIN
  m := regexp_match(lower(coalesce(p->>'value', p::text)), '(\d{1,2}) de ([a-zç]{3})[a-zç]*\.? de (\d{4})');
  IF m IS NULL THEN RETURN NULL; END IF;
  mo := array_position(ARRAY['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'], m[2]);
  IF mo IS NULL THEN RETURN NULL; END IF;
  RETURN make_date(m[3]::int, mo, m[1]::int);
EXCEPTION WHEN others THEN RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION public.inventory_unit_created_on(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_inventory_items_service(p_product_id integer, p_quantity integer, p_order_id uuid, p_minutes integer DEFAULT 20)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_ids uuid[]; v_count integer; v_expires timestamptz := now() + make_interval(mins => greatest(p_minutes, 1));
  v_supplier boolean;
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  -- Fornecedor recebe as BMs mais recentes; cliente final recebe as mais antigas (valem mais). Sem data: por último.
  SELECT EXISTS (SELECT 1 FROM public.orders o JOIN public.supplier_profiles s ON s.user_id = o.user_id AND s.active WHERE o.id = p_order_id) INTO v_supplier;
  SELECT array_agg(id) INTO v_ids FROM (
    SELECT i.id FROM public.inventory_items i
    JOIN public.inventory_batches b ON b.id = i.batch_id AND b.status = 'active'
    WHERE i.product_id = p_product_id AND i.status = 'available'
    ORDER BY (public.inventory_unit_created_on(i.secret_payload) IS NULL),
      CASE WHEN v_supplier THEN NULL ELSE public.inventory_unit_created_on(i.secret_payload) END ASC,
      CASE WHEN v_supplier THEN public.inventory_unit_created_on(i.secret_payload) END DESC,
      i.created_at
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