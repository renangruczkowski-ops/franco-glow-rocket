ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'production' CHECK(environment IN ('production','sandbox')), ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS orders_idempotency_unique ON public.orders(idempotency_key) WHERE idempotency_key IS NOT NULL;
ALTER TABLE public.wallet_ledger ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'production' CHECK(environment IN ('production','sandbox')), ADD COLUMN IF NOT EXISTS actor_admin_id uuid REFERENCES auth.users(id), ADD COLUMN IF NOT EXISTS adjustment_reason text;
ALTER TABLE public.order_item_deliveries ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'production' CHECK(environment IN ('production','sandbox')), ADD COLUMN IF NOT EXISTS inventory_item_id uuid REFERENCES public.inventory_items(id);
CREATE UNIQUE INDEX IF NOT EXISTS delivery_inventory_once ON public.order_item_deliveries(inventory_item_id) WHERE inventory_item_id IS NOT NULL;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS points_per_unit integer NOT NULL DEFAULT 0 CHECK(points_per_unit >= 0);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active' CHECK(account_status IN ('active','blocked')), ADD COLUMN IF NOT EXISTS blocked_at timestamptz, ADD COLUMN IF NOT EXISTS blocked_reason text;

CREATE OR REPLACE FUNCTION private.admin_adjust_wallet(
  _actor uuid, _target uuid, _real_delta bigint, _promo_delta bigint, _reason text, _idempotency_key text, _environment text DEFAULT 'production'
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _last public.wallet_ledger%ROWTYPE; _new_real bigint; _new_promo bigint; _entry uuid;
BEGIN
  IF NOT private.has_permission(_actor,'finance:write') AND NOT private.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF length(trim(_reason)) < 8 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  IF _real_delta=0 AND _promo_delta=0 THEN RAISE EXCEPTION 'ZERO_ADJUSTMENT'; END IF;
  IF _environment NOT IN ('production','sandbox') THEN RAISE EXCEPTION 'INVALID_ENVIRONMENT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_target::text||':'||_environment,0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id=_target AND environment=_environment ORDER BY created_at DESC,id DESC LIMIT 1;
  _new_real := coalesce(_last.real_balance_after_cents,0)+_real_delta;
  _new_promo := coalesce(_last.promo_balance_after_cents,0)+_promo_delta;
  IF _new_real<0 OR _new_promo<0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,metadata,environment,actor_admin_id,adjustment_reason)
  VALUES(_target,_idempotency_key,'admin_adjustment',_real_delta,_promo_delta,_new_real,_new_promo,_reason,jsonb_build_object('sandbox',_environment='sandbox'),_environment,_actor,_reason)
  ON CONFLICT(idempotency_key) DO UPDATE SET idempotency_key=EXCLUDED.idempotency_key RETURNING id INTO _entry;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data)
  VALUES(_actor,'wallet.adjust','wallet_ledger',_entry::text,_reason,jsonb_build_object('target_user_id',_target,'real_delta',_real_delta,'promo_delta',_promo_delta,'environment',_environment));
  RETURN _entry;
END $$;
REVOKE ALL ON FUNCTION private.admin_adjust_wallet(uuid,uuid,bigint,bigint,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.admin_adjust_wallet(uuid,uuid,bigint,bigint,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION private.create_sandbox_order(
  _actor uuid, _target uuid, _product_id bigint, _quantity integer, _idempotency_key text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _product public.products%ROWTYPE; _order_id uuid; _item_id uuid; _subtotal bigint; _last public.wallet_ledger%ROWTYPE; _balance bigint; _inventory public.inventory_items%ROWTYPE;
BEGIN
  IF NOT private.has_admin_access(_actor) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _quantity<1 OR _quantity>20 THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
  SELECT * INTO _order_id FROM public.orders WHERE idempotency_key=_idempotency_key AND environment='sandbox';
  IF _order_id IS NOT NULL THEN RETURN _order_id; END IF;
  SELECT * INTO _product FROM public.products WHERE id=_product_id AND active=true AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  _subtotal := _product.price_cents*_quantity;
  PERFORM pg_advisory_xact_lock(hashtextextended(_target::text||':sandbox',0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id=_target AND environment='sandbox' ORDER BY created_at DESC,id DESC LIMIT 1;
  _balance := coalesce(_last.real_balance_after_cents,0);
  IF _balance < _subtotal THEN RAISE EXCEPTION 'INSUFFICIENT_SANDBOX_BALANCE'; END IF;
  INSERT INTO public.orders(user_id,status,payment_status,subtotal_cents,total_cents,loyalty_eligible_cents,payment_method,paid_at,environment,idempotency_key,benefit_snapshot)
  VALUES(_target,'processing','confirmed',_subtotal,_subtotal,_subtotal,'wallet',now(),'sandbox',_idempotency_key,jsonb_build_object('sandbox',true,'points',_product.points_per_unit*_quantity)) RETURNING id INTO _order_id;
  INSERT INTO public.order_items(order_id,product_id,product_name,product_description,quantity,unit_price_cents,total_cents,eligibility_group)
  VALUES(_order_id,_product.id,_product.name,_product.description,_quantity,_product.price_cents,_subtotal,_product.eligibility_group) RETURNING id INTO _item_id;
  INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,reference_type,reference_id,metadata,environment)
  VALUES(_target,'purchase:'||_idempotency_key,'purchase',-_subtotal,_balance-_subtotal,coalesce(_last.promo_balance_after_cents,0),'Compra sandbox','order',_order_id,jsonb_build_object('sandbox',true),'sandbox');
  SELECT ii.* INTO _inventory FROM public.inventory_items ii JOIN public.inventory_batches b ON b.id=ii.batch_id WHERE ii.product_id=_product_id AND ii.status='available' AND b.environment='sandbox' ORDER BY ii.created_at FOR UPDATE SKIP LOCKED LIMIT 1;
  IF _inventory.id IS NOT NULL THEN
    UPDATE public.inventory_items SET status='sold',sold_order_item_id=_item_id,delivered_at=now() WHERE id=_inventory.id;
    INSERT INTO public.order_item_deliveries(order_item_id,status,delivery_reference,secure_payload,available_at,delivered_at,environment,inventory_item_id)
    VALUES(_item_id,'delivered','SANDBOX-'||left(_inventory.id::text,8),jsonb_build_object('sandbox',true,'message','Entrega fictícia de teste'),now(),now(),'sandbox',_inventory.id);
    UPDATE public.orders SET status='delivered' WHERE id=_order_id;
  ELSE
    INSERT INTO public.order_item_deliveries(order_item_id,status,delivery_reference,secure_payload,available_at,delivered_at,environment)
    VALUES(_item_id,'delivered','SANDBOX-DEMO',jsonb_build_object('sandbox',true,'message','Entrega fictícia sem ativo real'),now(),now(),'sandbox');
    UPDATE public.orders SET status='delivered' WHERE id=_order_id;
  END IF;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data) VALUES(_actor,'sandbox.order.complete','order',_order_id::text,'Fluxo administrativo sandbox',jsonb_build_object('target_user_id',_target,'product_id',_product_id,'quantity',_quantity));
  RETURN _order_id;
END $$;
REVOKE ALL ON FUNCTION private.create_sandbox_order(uuid,uuid,bigint,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.create_sandbox_order(uuid,uuid,bigint,integer,text) TO service_role;