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
    UPDATE public.products SET stock=greatest(stock-_item.quantity,0) WHERE id=_item.product_id;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' WHERE oi.order_id=_order_id AND d.id IS NULL) THEN
    UPDATE public.orders SET status='delivered' WHERE id=_order_id;
    INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'delivered','paid','delivered','Entrega automática concluída.');
    RETURN 'delivered';
  END IF;
  RETURN 'paid';
END $$;

-- Cobrança expirada/removida: cancela pedido aguardando pagamento e devolve reservas. Nunca libera nada.
CREATE OR REPLACE FUNCTION private.pix_cancel_order(_order_id uuid, _reference text, _reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _o public.orders%ROWTYPE; _a public.payment_attempts%ROWTYPE; _ids uuid[];
BEGIN
  SELECT * INTO _o FROM public.orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  SELECT * INTO _a FROM public.payment_attempts WHERE order_id=_order_id AND external_reference=_reference FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ATTEMPT_NOT_FOUND'; END IF;
  IF _a.status='confirmed' THEN RETURN 'already_confirmed'; END IF;
  IF _a.status='cancelled' THEN RETURN 'already_cancelled'; END IF;
  UPDATE public.payment_attempts SET status='cancelled', failure_reason=left(_reason,200) WHERE id=_a.id;
  IF _o.status <> 'awaiting_payment' THEN RETURN 'order_not_awaiting'; END IF;
  UPDATE public.orders SET status='cancelled', payment_status='failed' WHERE id=_order_id;
  SELECT array_agg(inventory_item_id) INTO _ids FROM public.inventory_reservations WHERE order_id=_order_id AND status='active';
  IF _ids IS NOT NULL THEN
    UPDATE public.inventory_reservations SET status='expired' WHERE inventory_item_id=ANY(_ids);
    INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,order_id,reason)
    SELECT i.id,i.product_id,i.batch_id,'reserved','available',_order_id,'cobrança PIX expirada/cancelada' FROM public.inventory_items i WHERE i.id=ANY(_ids) AND i.status='reserved';
    UPDATE public.inventory_items SET status='available', reserved_until=NULL WHERE id=ANY(_ids) AND status='reserved';
  END IF;
  INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'cancelled','awaiting_payment','cancelled',left('PIX não pago: '||_reason,300));
  RETURN 'cancelled';
END $$;

CREATE OR REPLACE FUNCTION public.pix_cancel_order_service(_order_id uuid,_reference text,_reason text)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=public,private,pg_temp AS $$ SELECT private.pix_cancel_order(_order_id,_reference,_reason) $$;

REVOKE ALL ON FUNCTION private.pix_cancel_order(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pix_cancel_order_service(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.pix_cancel_order(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pix_cancel_order_service(uuid,text,text) TO service_role;