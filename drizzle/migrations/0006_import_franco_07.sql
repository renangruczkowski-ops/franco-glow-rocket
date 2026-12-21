
-- >>> source: 20261007064445_330c5d12-8123-4e0a-a1f7-a589c072b7b3.sql
CREATE OR REPLACE FUNCTION public.proxy_pix_confirm_service(p_subscription uuid, p_reference text, p_received_cents bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; f public.proxy_fulfillments%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND'; END IF;
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id = s.id FOR UPDATE;
  IF f.id IS NULL OR f.payment_reference IS DISTINCT FROM p_reference THEN RAISE EXCEPTION 'REFERENCE_MISMATCH'; END IF;
  IF f.state <> 'awaiting_payment' THEN RETURN 'already_confirmed'; END IF;
  IF p_received_cents <> s.total_cents THEN RAISE EXCEPTION 'AMOUNT_MISMATCH'; END IF;
  IF s.status = 'cancelled' THEN
    -- pago depois de cancelado: registra para revisão manual, sem entregar automaticamente
    UPDATE public.proxy_fulfillments SET state = 'manual_review', last_error = 'PIX pago após cancelamento', updated_at = now() WHERE id = f.id;
    INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, reason) VALUES (f.id, 'awaiting_payment', 'manual_review', 'pix_after_cancel:' || p_reference);
    RETURN 'manual_review';
  END IF;
  IF s.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  UPDATE public.proxy_fulfillments SET state = 'payment_confirmed', updated_at = now() WHERE id = f.id;
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, reason) VALUES (f.id, 'awaiting_payment', 'payment_confirmed', 'pix:' || p_reference);
  UPDATE public.proxy_subscriptions SET status = 'provisioning', payment_method = 'pix' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description)
  VALUES (s.id, 'paid', 'awaiting_payment', 'provisioning', 'Pago com PIX.');
  RETURN 'confirmed';
END $$;

CREATE OR REPLACE FUNCTION public.proxy_pix_cancel_service(p_subscription uuid, p_reference text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; f public.proxy_fulfillments%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id = p_subscription FOR UPDATE;
  IF s.id IS NULL OR f.id IS NULL OR f.payment_reference IS DISTINCT FROM p_reference THEN RETURN 'not_found'; END IF;
  IF f.state <> 'awaiting_payment' OR s.status <> 'awaiting_payment' THEN RETURN 'skipped'; END IF;
  UPDATE public.proxy_subscriptions SET status = 'cancelled' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description)
  VALUES (s.id, 'cancelled', 'awaiting_payment', 'cancelled', left(coalesce(p_reason, 'PIX vencido'), 200));
  RETURN 'cancelled';
END $$;

REVOKE ALL ON FUNCTION public.proxy_pix_confirm_service(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.proxy_pix_cancel_service(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_pix_confirm_service(uuid, text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.proxy_pix_cancel_service(uuid, text, text) TO service_role;
;

-- >>> source: 20261007085053_d9f19906-c82c-46d2-a27d-eba3176dc312.sql
CREATE OR REPLACE FUNCTION public.proxy_pix_cancel_service(p_subscription uuid, p_reference text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; f public.proxy_fulfillments%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id = p_subscription FOR UPDATE;
  IF s.id IS NULL OR f.id IS NULL OR f.payment_reference IS DISTINCT FROM p_reference THEN RETURN 'not_found'; END IF;
  IF f.state <> 'awaiting_payment' THEN RETURN 'skipped'; END IF;
  UPDATE public.proxy_fulfillments SET last_error_code = 'pix_expired', last_error = left(coalesce(p_reason, 'PIX vencido'), 200), updated_at = now() WHERE id = f.id;
  IF s.status <> 'awaiting_payment' THEN RETURN 'skipped'; END IF;
  UPDATE public.proxy_subscriptions SET status = 'cancelled' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description)
  VALUES (s.id, 'cancelled', 'awaiting_payment', 'cancelled', left(coalesce(p_reason, 'PIX vencido'), 200));
  RETURN 'cancelled';
END $$;
REVOKE ALL ON FUNCTION public.proxy_pix_cancel_service(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_pix_cancel_service(uuid, text, text) TO service_role;
;

-- >>> source: 20261007112920_3e852edf-9f49-4fb4-b506-f26832908031.sql
CREATE OR REPLACE FUNCTION public.proxy_customer_pay_wallet_service(p_subscription uuid, p_user uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s public.proxy_subscriptions%ROWTYPE; fid uuid; v_key text; entry uuid; last public.wallet_ledger%ROWTYPE; new_real bigint; env text;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  IF s.id IS NULL OR s.owner_id <> p_user THEN RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND'; END IF;
  env := CASE WHEN s.is_qa THEN 'sandbox' ELSE 'production' END;
  IF NOT s.is_qa AND coalesce((SELECT ss.value::text FROM public.site_settings ss WHERE ss.key = 'proxy.wallet_checkout'), 'false') <> 'true' THEN
    RAISE EXCEPTION 'REAL_DEBIT_DISABLED';
  END IF;
  fid := public.proxy_fulfillment_open(s.id, p_user);
  v_key := 'proxy-wallet:' || fid;
  SELECT wl.id INTO entry FROM public.wallet_ledger wl WHERE wl.idempotency_key = v_key;
  IF entry IS NOT NULL THEN RETURN entry; END IF;
  IF s.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF s.total_cents <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(s.owner_id::text || ':' || env, 0));
  SELECT * INTO last FROM public.wallet_ledger wl WHERE wl.user_id = s.owner_id AND wl.environment = env ORDER BY wl.created_at DESC, wl.id DESC LIMIT 1;
  new_real := coalesce(last.real_balance_after_cents, 0) - s.total_cents;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (s.owner_id, v_key, 'purchase', -s.total_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Proxy PX-' || lpad(s.number::text, 6, '0'), 'proxy_fulfillment', fid, '{}'::jsonb, env)
  RETURNING id INTO entry;
  UPDATE public.proxy_fulfillments SET state = 'payment_confirmed', payment_method = 'wallet', payment_reference = entry::text, updated_at = now() WHERE id = fid AND state = 'awaiting_payment';
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, actor_user_id, reason) VALUES (fid, 'awaiting_payment', 'payment_confirmed', p_user, 'wallet:' || entry);
  UPDATE public.proxy_subscriptions SET status = 'provisioning', payment_method = 'wallet' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description, actor_user_id)
  VALUES (s.id, 'paid', 'awaiting_payment', 'provisioning', 'Pago com saldo da conta.', p_user);
  RETURN entry;
END $function$;
REVOKE ALL ON FUNCTION public.proxy_customer_pay_wallet_service(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_customer_pay_wallet_service(uuid, uuid) TO service_role;
;

-- >>> source: 0000_asaas_sandbox_tests.sql
CREATE TABLE public.asaas_sandbox_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asaas_payment_id text UNIQUE,
  value_cents integer NOT NULL CHECK (value_cents BETWEEN 500 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed')),
  provider_status text,
  confirm_count integer NOT NULL DEFAULT 0,
  confirmed_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.asaas_sandbox_tests TO service_role;
ALTER TABLE public.asaas_sandbox_tests ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.asaas_sandbox_webhook_log (
  id bigserial PRIMARY KEY,
  event_id text UNIQUE,
  event_type text,
  payment_id text,
  outcome text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.asaas_sandbox_webhook_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.asaas_sandbox_webhook_log_id_seq TO service_role;
ALTER TABLE public.asaas_sandbox_webhook_log ENABLE ROW LEVEL SECURITY;

-- Confirmação atômica: só muda de pending para confirmed uma vez.
CREATE OR REPLACE FUNCTION public.asaas_sandbox_confirm(p_payment_id text, p_received_cents integer, p_provider_status text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_rows integer;
BEGIN
  UPDATE public.asaas_sandbox_tests
     SET status = 'confirmed', confirmed_at = now(), confirm_count = confirm_count + 1, provider_status = p_provider_status
   WHERE asaas_payment_id = p_payment_id AND status = 'pending' AND p_received_cents >= value_cents;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END $$;
REVOKE ALL ON FUNCTION public.asaas_sandbox_confirm(text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_sandbox_confirm(text, integer, text) TO service_role;
;

-- >>> source: 0001_asaas_sandbox_checkout.sql
-- Sandbox orders may use hidden sandbox-only products (never visible in the store).
CREATE OR REPLACE FUNCTION public.guard_order_item_product()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.product_id IS NOT NULL AND NOT private.product_is_public(NEW.product_id, true) THEN
    IF EXISTS (SELECT 1 FROM public.orders o JOIN public.products p ON p.id = NEW.product_id
               WHERE o.id = NEW.order_id AND o.environment = 'sandbox' AND p.is_sandbox AND p.active AND p.archived_at IS NULL) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'PRODUCT_NOT_PURCHASABLE' USING HINT = 'Produto oculto, indisponível ou arquivado.';
  END IF;
  RETURN NEW;
END $function$;

-- One open Asaas sandbox charge per order; one attempt per Asaas payment id.
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_asaas_sbx_order_uq
  ON public.payment_attempts(order_id) WHERE method = 'pix' AND environment = 'sandbox' AND external_reference LIKE 'asaas-sbx%' AND status IN ('pending','confirmed');
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_asaas_sbx_ref_uq
  ON public.payment_attempts(external_reference) WHERE external_reference LIKE 'asaas-sbx%';
;

-- >>> source: 0002_grant_sandbox_order_service_role.sql
GRANT EXECUTE ON FUNCTION public.create_sandbox_order_service(uuid, uuid, bigint, integer, text) TO service_role;
;

-- >>> source: 0003_enable_pg_net.sql
CREATE EXTENSION IF NOT EXISTS pg_net;
;

-- >>> source: 0004_asaas_sandbox_expiry_wake.sql
-- lovable-cron-fallback-reviewed: 3-min PIX deadline needs server-side expiry with an Asaas DELETE call; job armed only while pending sandbox charges exist and unscheduled after drain.
CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_arm()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  -- Import note: this app's minute callback is a managed schedule; SQL no longer arms or removes cron jobs.
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_asaas_sbx_expiry_arm ON public.payment_attempts;
CREATE TRIGGER trg_asaas_sbx_expiry_arm AFTER INSERT OR UPDATE OF external_reference, status ON public.payment_attempts
  FOR EACH ROW EXECUTE FUNCTION public.asaas_sbx_expiry_arm();

CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_disarm_if_drained()
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.payment_attempts WHERE environment='sandbox' AND status='pending' AND external_reference LIKE 'asaas-sbx:%') THEN
    RETURN false;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.asaas_sbx_expiry_disarm_if_drained() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_sbx_expiry_disarm_if_drained() TO service_role;
REVOKE ALL ON FUNCTION public.asaas_sbx_expiry_arm() FROM PUBLIC, anon, authenticated;
;

-- >>> source: 0005_asaas_sandbox_expiry_lock.sql
-- lovable-cron-fallback-reviewed: same armed-only-while-pending job; adds a shared lock so arming and disarming cannot race.
CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_arm()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  -- Import note: this app's minute callback is a managed schedule; SQL no longer arms or removes cron jobs.
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_disarm_if_drained()
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('asaas-sandbox-expire', 0));
  IF EXISTS (SELECT 1 FROM public.payment_attempts WHERE environment='sandbox' AND status='pending' AND external_reference LIKE 'asaas-sbx:%') THEN
    RETURN false;
  END IF;
  RETURN true;
END $$;
;

-- >>> source: 0006_asaas_production_pix.sql
-- lovable-cron-fallback-reviewed: 3-minute PIX deadline must release stock within ~1 min; job armed only while a production Asaas PIX is pending and unscheduled after drain (same proven pattern as sandbox).
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_asaas_prd_order_uq ON public.payment_attempts (order_id)
  WHERE method = 'pix' AND environment = 'production' AND external_reference LIKE 'asaas-prd%' AND status IN ('pending','confirmed');
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_asaas_prd_ref_uq ON public.payment_attempts (external_reference)
  WHERE external_reference LIKE 'asaas-prd%';

CREATE OR REPLACE FUNCTION public.asaas_prd_expiry_arm()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Import note: this app's minute callback is a managed schedule; SQL no longer arms or removes cron jobs.
  RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.asaas_prd_expiry_disarm_if_drained()
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('asaas-prd-expire', 0));
  IF EXISTS (SELECT 1 FROM public.payment_attempts WHERE environment='production' AND status='pending' AND external_reference LIKE 'asaas-prd%') THEN
    RETURN false;
  END IF;
  RETURN true;
END $function$;

REVOKE ALL ON FUNCTION public.asaas_prd_expiry_arm() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asaas_prd_expiry_disarm_if_drained() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_prd_expiry_disarm_if_drained() TO service_role;

DROP TRIGGER IF EXISTS trg_asaas_prd_expiry_arm ON public.payment_attempts;
CREATE TRIGGER trg_asaas_prd_expiry_arm AFTER INSERT OR UPDATE OF external_reference, status ON public.payment_attempts
  FOR EACH ROW EXECUTE FUNCTION public.asaas_prd_expiry_arm();
;

-- >>> source: 0007_digital_delivery_content_quantity.sql
CREATE OR REPLACE FUNCTION public.digital_delivery_value(p jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
SELECT CASE WHEN jsonb_typeof(p->'value')='string' AND btrim(p->>'value')<>'' THEN p->>'value' WHEN NOT p ? 'value' AND jsonb_typeof(p->'credencial')='string' AND btrim(p->>'credencial')<>'' THEN p->>'credencial' ELSE NULL END
$$;
REVOKE ALL ON FUNCTION public.digital_delivery_value(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.digital_delivery_value(jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.deliver_inventory_item_service(p_order_item_id uuid,p_environment text DEFAULT 'production') RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE oi public.order_items%ROWTYPE; o public.orders%ROWTYPE; d public.order_item_deliveries%ROWTYPE; ids uuid[]; u record; units jsonb := '[]'; text_value text := ''; result_id uuid; sb boolean;
BEGIN
 SELECT * INTO oi FROM public.order_items WHERE id=p_order_item_id;
 SELECT * INTO o FROM public.orders WHERE id=oi.order_id FOR UPDATE;
 IF o.id IS NULL THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 IF o.environment IS DISTINCT FROM p_environment OR o.payment_status<>'confirmed' OR o.status IN ('cancelled','refunded','charged_back') THEN RETURN NULL; END IF;
 SELECT * INTO d FROM public.order_item_deliveries WHERE order_item_id=oi.id FOR UPDATE;
 IF d.status='delivered' THEN
   IF d.environment=o.environment AND public.digital_delivery_value(d.secure_payload) IS NOT NULL AND (oi.quantity=1 OR jsonb_array_length(d.secure_payload->'units')=oi.quantity) THEN RETURN d.id; END IF;
   RETURN NULL;
 END IF;
 SELECT is_sandbox INTO sb FROM public.products WHERE id=oi.product_id;
 IF coalesce(sb,false) IS DISTINCT FROM (o.environment='sandbox') THEN RETURN NULL; END IF;
 SELECT array_agg(id) INTO ids FROM (
 SELECT i.id FROM public.inventory_items i JOIN public.inventory_batches b ON b.id=i.batch_id JOIN public.inventory_reservations r ON r.inventory_item_id=i.id
 WHERE r.order_id=o.id AND r.status='active' AND i.status='reserved' AND i.product_id=oi.product_id AND b.product_id=oi.product_id AND b.environment=o.environment
 ORDER BY i.created_at,i.id FOR UPDATE OF i,r LIMIT oi.quantity
 ) selected;
 IF coalesce(cardinality(ids),0)<>oi.quantity THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.inventory_items WHERE id=ANY(ids) AND public.digital_delivery_value(secret_payload) IS NULL) THEN RETURN NULL; END IF;
 FOR u IN SELECT * FROM public.inventory_items WHERE id=ANY(ids) ORDER BY created_at,id LOOP
   units:=units||jsonb_build_array(jsonb_build_object('inventory_item_id',u.id,'value',public.digital_delivery_value(u.secret_payload)));
   text_value:=text_value||CASE WHEN text_value='' THEN '' ELSE E'\n\n' END||public.digital_delivery_value(u.secret_payload);
 END LOOP;
 UPDATE public.inventory_items SET status='sold',sold_order_item_id=oi.id,delivered_at=now(),reserved_until=NULL WHERE id=ANY(ids) AND status='reserved';
 UPDATE public.inventory_reservations SET status='consumed' WHERE inventory_item_id=ANY(ids) AND order_id=o.id AND status='active';
 INSERT INTO public.order_item_deliveries(order_item_id,status,secure_payload,available_at,delivered_at,environment,inventory_item_id)
 VALUES(oi.id,'delivered',jsonb_build_object('value',text_value,'units',units),now(),now(),o.environment,ids[1])
 ON CONFLICT(order_item_id) DO UPDATE SET status=excluded.status,secure_payload=excluded.secure_payload,available_at=excluded.available_at,delivered_at=excluded.delivered_at,environment=excluded.environment,inventory_item_id=excluded.inventory_item_id RETURNING id INTO result_id;
 INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,order_id,reason)
 SELECT i.id,i.product_id,i.batch_id,'reserved','sold',o.id,'entrega do pedido' FROM public.inventory_items i WHERE i.id=ANY(ids);
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.deliver_inventory_item_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_inventory_item_service(uuid,text) TO service_role;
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
 END LOOP;
 IF NOT EXISTS (SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' AND public.digital_delivery_value(d.secure_payload) IS NOT NULL WHERE oi.order_id=_order_id AND d.id IS NULL) THEN
 UPDATE public.orders SET status='delivered' WHERE id=_order_id;
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'delivered','paid','delivered','Entrega automática concluída.');
 RETURN 'delivered';
 END IF;
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=_order_id;
 RETURN 'paid';
END $$;
CREATE OR REPLACE FUNCTION private.create_sandbox_order(_actor uuid, _target uuid, _product_id bigint, _quantity integer, _idempotency_key text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _product public.products%ROWTYPE; _order_id uuid; _item_id uuid; _subtotal bigint; _last public.wallet_ledger%ROWTYPE; _balance bigint;
BEGIN
 IF NOT private.has_admin_access(_actor) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF _quantity<1 OR _quantity>20 THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('sandbox-order:'||_idempotency_key,0));
 SELECT id INTO _order_id FROM public.orders WHERE idempotency_key=_idempotency_key AND environment='sandbox';
 IF _order_id IS NOT NULL THEN RETURN _order_id; END IF;
 SELECT * INTO _product FROM public.products WHERE id=_product_id AND active=true AND archived_at IS NULL AND is_sandbox AND source_type='own' FOR UPDATE;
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
 IF _product.delivery_type='digital_stock' THEN
 PERFORM public.reserve_inventory_items_service(_product.id,_quantity,_order_id,20);
 IF public.deliver_inventory_item_service(_item_id,'sandbox') IS NOT NULL THEN
 UPDATE public.orders SET status='delivered' WHERE id=_order_id;
 ELSE
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=_order_id;
 END IF;
 ELSE
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=_order_id;
 END IF;
 INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data) VALUES(_actor,'sandbox.order.complete','order',_order_id::text,'Fluxo administrativo sandbox',jsonb_build_object('target_user_id',_target,'product_id',_product_id,'quantity',_quantity));
 RETURN _order_id;
END $$;
REVOKE ALL ON FUNCTION private.create_sandbox_order(uuid,uuid,bigint,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.create_sandbox_order(uuid,uuid,bigint,integer,text) TO service_role;
;

-- >>> source: 0008_restore_authenticated_role_checks.sql
-- Both helpers scope role inspection to the caller (or an existing Super Admin).
-- Restore authenticated invocation needed by Notion server checks and coupon RLS;
-- anonymous callers remain blocked. No role assignments or application data change.
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
;

-- >>> source: 0009_digital_delivery_safe_retry_content.sql
CREATE OR REPLACE FUNCTION public.digital_delivery_complete(p jsonb, q integer) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 SELECT coalesce(q > 0 AND public.digital_delivery_value(p) IS NOT NULL AND CASE WHEN q=1 THEN true WHEN jsonb_typeof(p->'units')='array' THEN jsonb_array_length(p->'units')=q AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p->'units') u WHERE public.digital_delivery_value(u) IS NULL) ELSE false END,false)
$$;
REVOKE ALL ON FUNCTION public.digital_delivery_complete(jsonb,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.digital_delivery_complete(jsonb,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.deliver_inventory_item_service(p_order_item_id uuid,p_environment text DEFAULT 'production') RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE oi public.order_items%ROWTYPE; o public.orders%ROWTYPE; d public.order_item_deliveries%ROWTYPE; ids uuid[]; u record; units jsonb := '[]'; text_value text := ''; result_id uuid; sb boolean;
BEGIN
 SELECT * INTO oi FROM public.order_items WHERE id=p_order_item_id;
 SELECT * INTO o FROM public.orders WHERE id=oi.order_id FOR UPDATE;
 IF o.id IS NULL THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 IF o.environment IS DISTINCT FROM p_environment OR o.payment_status<>'confirmed' OR o.status IN ('cancelled','refunded','charged_back') THEN RETURN NULL; END IF;
 SELECT * INTO d FROM public.order_item_deliveries WHERE order_item_id=oi.id FOR UPDATE;
 IF d.status='delivered' THEN
   IF d.environment=o.environment AND public.digital_delivery_complete(d.secure_payload,oi.quantity) THEN RETURN d.id; END IF;
   RETURN NULL;
 END IF;
 SELECT is_sandbox INTO sb FROM public.products WHERE id=oi.product_id;
 IF coalesce(sb,false) IS DISTINCT FROM (o.environment='sandbox') THEN RETURN NULL; END IF;
 SELECT array_agg(id) INTO ids FROM (
 SELECT i.id FROM public.inventory_items i JOIN public.inventory_batches b ON b.id=i.batch_id JOIN public.inventory_reservations r ON r.inventory_item_id=i.id
 WHERE r.order_id=o.id AND r.status='active' AND i.status='reserved' AND i.product_id=oi.product_id AND b.product_id=oi.product_id AND b.environment=o.environment
 ORDER BY i.created_at,i.id FOR UPDATE OF i,r LIMIT oi.quantity
 ) selected;
 IF coalesce(cardinality(ids),0)<>oi.quantity THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.inventory_items WHERE id=ANY(ids) AND public.digital_delivery_value(secret_payload) IS NULL) THEN RETURN NULL; END IF;
 FOR u IN SELECT * FROM public.inventory_items WHERE id=ANY(ids) ORDER BY created_at,id LOOP
   units:=units||jsonb_build_array(jsonb_build_object('inventory_item_id',u.id,'value',public.digital_delivery_value(u.secret_payload)));
   text_value:=text_value||CASE WHEN text_value='' THEN '' ELSE E'\n\n' END||public.digital_delivery_value(u.secret_payload);
 END LOOP;
 UPDATE public.inventory_items SET status='sold',sold_order_item_id=oi.id,delivered_at=now(),reserved_until=NULL WHERE id=ANY(ids) AND status='reserved';
 UPDATE public.inventory_reservations SET status='consumed' WHERE inventory_item_id=ANY(ids) AND order_id=o.id AND status='active';
 INSERT INTO public.order_item_deliveries(order_item_id,status,secure_payload,available_at,delivered_at,environment,inventory_item_id)
 VALUES(oi.id,'delivered',jsonb_build_object('value',text_value,'units',units),now(),now(),o.environment,ids[1])
 ON CONFLICT(order_item_id) DO UPDATE SET status=excluded.status,secure_payload=excluded.secure_payload,available_at=excluded.available_at,delivered_at=excluded.delivered_at,environment=excluded.environment,inventory_item_id=excluded.inventory_item_id RETURNING id INTO result_id;
 INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,order_id,reason)
 SELECT i.id,i.product_id,i.batch_id,'reserved','sold',o.id,'entrega do pedido' FROM public.inventory_items i WHERE i.id=ANY(ids);
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.deliver_inventory_item_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_inventory_item_service(uuid,text) TO service_role;
;

-- >>> source: 0010_digital_delivery_completion_guard.sql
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
 END LOOP;
 IF NOT EXISTS (SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' AND d.environment=_o.environment AND public.digital_delivery_complete(d.secure_payload,oi.quantity) WHERE oi.order_id=_order_id AND d.id IS NULL) THEN
 UPDATE public.orders SET status='delivered' WHERE id=_order_id;
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'delivered','paid','delivered','Entrega automática concluída.');
 RETURN 'delivered';
 END IF;
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=_order_id;
 RETURN 'paid';
END $$;
REVOKE ALL ON FUNCTION private.pix_confirm_order(uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.pix_confirm_order(uuid,text,bigint,text) TO service_role;
;

-- >>> source: 0011_sicoob_retry_original_digital_units.sql
CREATE OR REPLACE FUNCTION public.sicoob_retry_digital_delivery_service(p_order_id uuid,p_reference text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o public.orders%ROWTYPE; i record;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF o.id IS NULL OR o.created_at < '2026-10-09T17:54:43Z'::timestamptz THEN RETURN 'historical_skipped'; END IF;
 IF o.payment_status IS DISTINCT FROM 'confirmed' OR o.status NOT IN ('paid','processing','awaiting_delivery') THEN RETURN 'skipped'; END IF;
 IF p_reference NOT LIKE 'sicoob:%' OR NOT EXISTS(SELECT 1 FROM public.payment_attempts a WHERE a.order_id=o.id AND a.external_reference=p_reference AND a.status='confirmed' AND a.environment=o.environment) THEN RETURN 'skipped'; END IF;
 UPDATE public.inventory_reservations r SET expires_at='infinity'::timestamptz FROM public.inventory_items u,public.inventory_batches b WHERE r.order_id=o.id AND r.status='active' AND u.id=r.inventory_item_id AND u.status='reserved' AND b.id=u.batch_id AND b.environment=o.environment AND EXISTS(SELECT 1 FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND oi.product_id=u.product_id AND p.delivery_type='digital_stock');
 FOR i IN SELECT oi.id FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.delivery_type='digital_stock' LOOP
  PERFORM public.deliver_inventory_item_service(i.id,o.environment);
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id) AND NOT EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' AND d.environment=o.environment AND public.digital_delivery_complete(d.secure_payload,oi.quantity) WHERE oi.order_id=o.id AND d.id IS NULL) THEN
  UPDATE public.orders SET status='delivered' WHERE id=o.id;
  INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(o.id,'delivered',o.status,'delivered','Entrega automática retomada com as unidades originais.');
  RETURN 'delivered';
 END IF;
 RETURN 'awaiting_delivery';
END $$;
REVOKE ALL ON FUNCTION public.sicoob_retry_digital_delivery_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sicoob_retry_digital_delivery_service(uuid,text) TO service_role;
;

-- >>> source: 0012_automatic_digital_order_completion.sql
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
;

-- >>> source: 0013_digital_completion_after_content_registration.sql
CREATE OR REPLACE FUNCTION public.refresh_automatic_digital_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 UPDATE public.orders o SET status=o.status FROM public.order_items oi WHERE oi.id=NEW.order_item_id AND o.id=oi.order_id AND o.created_at >= '2026-10-09T18:20:17Z'::timestamptz AND o.payment_status='confirmed' AND o.status IN ('paid','processing','awaiting_delivery') AND NOT EXISTS(SELECT 1 FROM public.payment_attempts a WHERE a.order_id=o.id AND a.external_reference LIKE 'asaas%');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.refresh_automatic_digital_completion() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_automatic_digital_completion() TO service_role;
CREATE TRIGGER deliveries_refresh_automatic_completion AFTER INSERT OR UPDATE OF status,secure_payload ON public.order_item_deliveries FOR EACH ROW EXECUTE FUNCTION public.refresh_automatic_digital_completion();
;

-- >>> source: 0014_digital_completion_idempotent_event.sql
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
 IF OLD.status IS DISTINCT FROM 'completed' THEN
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(NEW.id,'completed',OLD.status,'completed','Entrega digital completa; pedido concluído automaticamente.');
 END IF;
 RETURN NEW;
END $$;
;
