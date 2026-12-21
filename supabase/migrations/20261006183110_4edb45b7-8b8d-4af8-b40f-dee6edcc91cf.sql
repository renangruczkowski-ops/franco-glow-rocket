CREATE OR REPLACE FUNCTION public.create_sandbox_order_service(_actor uuid, _target uuid, _product_id bigint, _quantity integer, _idempotency_key text)
RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public', 'private', 'pg_temp' AS $$
BEGIN
  -- Saldo sandbox só compra produto fictício ("[TESTE]"); produto real é recusado.
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _product_id AND name LIKE '[TESTE]%') THEN
    RAISE EXCEPTION 'SANDBOX_REAL_PRODUCT';
  END IF;
  RETURN private.create_sandbox_order(_actor,_target,_product_id,_quantity,_idempotency_key);
END $$;