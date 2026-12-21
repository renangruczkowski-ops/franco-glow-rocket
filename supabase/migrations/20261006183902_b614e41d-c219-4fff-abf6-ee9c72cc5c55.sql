ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_sandbox boolean NOT NULL DEFAULT false;
UPDATE public.products SET is_sandbox = true WHERE id IN (198,199,200,201,202,203) AND source_type = 'own';

-- is_sandbox: só definido na criação por servidor/migração; imutável depois (renomear não muda nada).
CREATE OR REPLACE FUNCTION public.guard_product_sandbox_flag()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_role text;
BEGIN
  v_role := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  IF TG_OP = 'INSERT' THEN
    IF v_role IN ('anon','authenticated') THEN NEW.is_sandbox := false; END IF;
    IF NEW.is_sandbox AND coalesce(NEW.source_type,'own') <> 'own' THEN RAISE EXCEPTION 'SANDBOX_PRODUCT_MUST_BE_OWN'; END IF;
  ELSE
    NEW.is_sandbox := OLD.is_sandbox;
    IF NEW.is_sandbox AND coalesce(NEW.source_type,'own') <> 'own' THEN RAISE EXCEPTION 'SANDBOX_PRODUCT_MUST_BE_OWN'; END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_product_sandbox_flag ON public.products;
CREATE TRIGGER guard_product_sandbox_flag BEFORE INSERT OR UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.guard_product_sandbox_flag();

-- Estoque de produto sandbox só em lote sandbox, e vice-versa.
CREATE OR REPLACE FUNCTION public.guard_inventory_environment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_sb boolean; v_env text;
BEGIN
  IF NEW.batch_id IS NULL THEN RETURN NEW; END IF;
  SELECT is_sandbox INTO v_sb FROM public.products WHERE id = NEW.product_id;
  SELECT environment INTO v_env FROM public.inventory_batches WHERE id = NEW.batch_id;
  IF coalesce(v_sb,false) <> (v_env = 'sandbox') THEN RAISE EXCEPTION 'INVENTORY_ENVIRONMENT_MISMATCH'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_inventory_environment ON public.inventory_items;
CREATE TRIGGER guard_inventory_environment BEFORE INSERT ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.guard_inventory_environment();

CREATE OR REPLACE FUNCTION public.create_sandbox_order_service(_actor uuid, _target uuid, _product_id bigint, _quantity integer, _idempotency_key text)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _product_id AND is_sandbox = true AND source_type = 'own') THEN
    RAISE EXCEPTION 'SANDBOX_REAL_PRODUCT';
  END IF;
  RETURN private.create_sandbox_order(_actor,_target,_product_id,_quantity,_idempotency_key);
END $function$;

CREATE OR REPLACE FUNCTION private.qa_customer_test_order(_user uuid, _product_id bigint, _idempotency_key text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE _p public.products%ROWTYPE; _order uuid;
BEGIN
  SELECT id INTO _order FROM public.orders WHERE idempotency_key=_idempotency_key AND environment='sandbox' AND user_id=_user;
  IF _order IS NOT NULL THEN RETURN _order; END IF;
  SELECT * INTO _p FROM public.products WHERE id=_product_id AND active AND visible AND archived_at IS NULL AND delivery_type='digital_stock' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  IF NOT _p.is_sandbox OR _p.source_type <> 'own' THEN RAISE EXCEPTION 'ONLY_TEST_PRODUCTS'; END IF;
  INSERT INTO public.orders(user_id,status,payment_status,subtotal_cents,total_cents,loyalty_eligible_cents,payment_method,environment,idempotency_key,benefit_snapshot)
  VALUES(_user,'awaiting_payment','pending',_p.price_cents,_p.price_cents,0,'pix','sandbox',_idempotency_key,jsonb_build_object('sandbox',true,'provider','qa'))
  RETURNING id INTO _order;
  INSERT INTO public.order_items(order_id,product_id,product_name,product_description,quantity,unit_price_cents,total_cents,eligibility_group)
  VALUES(_order,_p.id,_p.name,_p.description,1,_p.price_cents,_p.price_cents,_p.eligibility_group);
  PERFORM public.reserve_inventory_items_service(_p.id::integer,1,_order,60);
  INSERT INTO public.order_events(order_id,event_type,to_status,description) VALUES(_order,'created','awaiting_payment','Pedido de teste QA do cliente (sem cobrança).');
  INSERT INTO public.payment_attempts(order_id,method,amount_cents,status,external_reference,environment)
  VALUES(_order,'pix',_p.price_cents,'pending','qa:'||_order::text,'sandbox');
  RETURN _order;
END $function$;