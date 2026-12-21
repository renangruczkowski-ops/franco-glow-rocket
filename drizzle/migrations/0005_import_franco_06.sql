
-- >>> source: 20261006053943_9f3dfc52-dce2-439b-8c11-ea20fab9b54a.sql
ALTER TABLE public.proxy_plans
  ADD COLUMN IF NOT EXISTS quantity_step integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS quick_quantities integer[] NOT NULL DEFAULT '{1,5,10,25,50}',
  ADD COLUMN IF NOT EXISTS allowed_purposes text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS recommended_purpose text,
  ADD COLUMN IF NOT EXISTS renewal_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.proxy_subscriptions
  ADD COLUMN IF NOT EXISTS subtotal_cents bigint,
  ADD COLUMN IF NOT EXISTS coupon_code text,
  ADD COLUMN IF NOT EXISTS discount_cents bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method text;

CREATE OR REPLACE FUNCTION public.proxy_customer_pay_wallet_service(p_subscription uuid, p_user uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; fid uuid; key text; entry uuid; last public.wallet_ledger%ROWTYPE; new_real bigint; env text;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription FOR UPDATE;
  IF s.id IS NULL OR s.owner_id <> p_user THEN RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND'; END IF;
  env := CASE WHEN s.is_qa THEN 'sandbox' ELSE 'production' END;
  IF NOT s.is_qa AND coalesce((SELECT value::text FROM public.site_settings WHERE key = 'proxy.wallet_checkout'), 'false') <> 'true' THEN
    RAISE EXCEPTION 'REAL_DEBIT_DISABLED';
  END IF;
  fid := public.proxy_fulfillment_open(s.id, p_user);
  key := 'proxy-wallet:' || fid;
  SELECT id INTO entry FROM public.wallet_ledger WHERE idempotency_key = key;
  IF entry IS NOT NULL THEN RETURN entry; END IF;
  IF s.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF s.total_cents <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(s.owner_id::text || ':' || env, 0));
  SELECT * INTO last FROM public.wallet_ledger WHERE user_id = s.owner_id AND environment = env ORDER BY created_at DESC, id DESC LIMIT 1;
  new_real := coalesce(last.real_balance_after_cents, 0) - s.total_cents;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (s.owner_id, key, 'purchase', -s.total_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Proxy PX-' || lpad(s.number::text, 6, '0'), 'proxy_fulfillment', fid, '{}'::jsonb, env)
  RETURNING id INTO entry;
  UPDATE public.proxy_fulfillments SET state = 'payment_confirmed', payment_method = 'wallet', payment_reference = entry::text, updated_at = now() WHERE id = fid AND state = 'awaiting_payment';
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, actor_user_id, reason) VALUES (fid, 'awaiting_payment', 'payment_confirmed', p_user, 'wallet:' || entry);
  UPDATE public.proxy_subscriptions SET status = 'provisioning', payment_method = 'wallet' WHERE id = s.id;
  INSERT INTO public.proxy_subscription_events (subscription_id, event_type, from_status, to_status, description, actor_user_id)
  VALUES (s.id, 'paid', 'awaiting_payment', 'provisioning', 'Pago com saldo da conta.', p_user);
  RETURN entry;
END $$;
REVOKE ALL ON FUNCTION public.proxy_customer_pay_wallet_service(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_customer_pay_wallet_service(uuid, uuid) TO service_role;
;

-- >>> source: 20261006055339_11acad79-2f4b-45ef-be92-1ee2b00c94a7.sql
CREATE OR REPLACE FUNCTION private.admin_adjust_wallet(_actor uuid, _target uuid, _real_delta bigint, _promo_delta bigint, _reason text, _idempotency_key text, _environment text DEFAULT 'production'::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'private', 'public', 'pg_temp'
AS $function$
DECLARE _last public.wallet_ledger%ROWTYPE; _new_real bigint; _new_promo bigint; _entry uuid; _existing uuid; _is_super boolean;
BEGIN
  _is_super := private.has_role(_actor,'super_admin');
  IF NOT private.has_permission(_actor,'finance:write') AND NOT _is_super THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF (_real_delta > 0 OR _promo_delta > 0) AND NOT _is_super AND NOT EXISTS (SELECT 1 FROM public.finance_approvers WHERE user_id=_actor AND _environment = ANY(environments)) THEN RAISE EXCEPTION 'NOT_APPROVER'; END IF;
  IF length(trim(coalesce(_reason,''))) < 8 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  IF _real_delta=0 AND _promo_delta=0 THEN RAISE EXCEPTION 'ZERO_ADJUSTMENT'; END IF;
  IF _environment NOT IN ('production','sandbox') THEN RAISE EXCEPTION 'INVALID_ENVIRONMENT'; END IF;
  SELECT id INTO _existing FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_target::text||':'||_environment,0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id=_target AND environment=_environment ORDER BY created_at DESC,id DESC LIMIT 1;
  _new_real := coalesce(_last.real_balance_after_cents,0)+_real_delta;
  _new_promo := coalesce(_last.promo_balance_after_cents,0)+_promo_delta;
  IF _new_real<0 OR _new_promo<0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  PERFORM set_config('franco.ledger_origin','admin_adjustment',true);
  INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,metadata,environment,actor_admin_id,adjustment_reason)
  VALUES(_target,_idempotency_key,'admin_adjustment',_real_delta,_promo_delta,_new_real,_new_promo,_reason,jsonb_build_object('sandbox',_environment='sandbox'),_environment,_actor,_reason)
  ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO _entry;
  PERFORM set_config('franco.ledger_origin','',true);
  IF _entry IS NULL THEN SELECT id INTO _entry FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key; RETURN _entry; END IF;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,request_id,before_data,after_data)
  VALUES(_actor,'wallet.adjust','wallet_ledger',_entry::text,_reason,_idempotency_key,
         jsonb_build_object('real_balance_cents',coalesce(_last.real_balance_after_cents,0),'promo_balance_cents',coalesce(_last.promo_balance_after_cents,0),'environment',_environment),
         jsonb_build_object('target_user_id',_target,'real_delta',_real_delta,'promo_delta',_promo_delta,'environment',_environment,
           'kind',CASE WHEN _real_delta+_promo_delta>0 THEN 'credit' ELSE 'debit' END,
           'real_balance_cents',_new_real,'promo_balance_cents',_new_promo,'outcome','success'))
  ON CONFLICT DO NOTHING;
  RETURN _entry;
END $function$;

INSERT INTO public.site_settings (key, value, label) VALUES ('security.wallet_adjust_require_2fa', 'false'::jsonb, 'Exigir 2FA para alterações manuais de saldo') ON CONFLICT (key) DO NOTHING;
;

-- >>> source: 20261006055608_96cfae93-55d6-41fb-a636-7964cf3142e0.sql
CREATE OR REPLACE FUNCTION public.admin_account_security_service(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT jsonb_build_object(
    'created_at', u.created_at, 'updated_at', u.updated_at, 'email_confirmed_at', u.email_confirmed_at,
    'last_sign_in_at', u.last_sign_in_at, 'providers', u.raw_app_meta_data->'providers',
    'signup_meta_keys', (SELECT coalesce(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(coalesce(u.raw_user_meta_data,'{}'::jsonb)) k),
    'signup_meta_suspicious', (u.raw_user_meta_data ?| array['role','roles','is_admin','isAdmin','app_metadata']),
    'sessions', (SELECT coalesce(jsonb_agg(jsonb_build_object('created_at', s.created_at, 'updated_at', s.updated_at, 'ip', host(s.ip), 'user_agent', s.user_agent, 'aal', s.aal) ORDER BY s.created_at DESC), '[]'::jsonb) FROM auth.sessions s WHERE s.user_id = u.id),
    'mfa', (SELECT coalesce(jsonb_agg(jsonb_build_object('type', f.factor_type, 'status', f.status, 'created_at', f.created_at)), '[]'::jsonb) FROM auth.mfa_factors f WHERE f.user_id = u.id),
    'auth_events', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.payload->>'action', 'ip', a.ip_address) ORDER BY a.created_at DESC), '[]'::jsonb)
                    FROM (SELECT * FROM auth.audit_log_entries a WHERE a.payload->>'actor_id' = u.id::text ORDER BY a.created_at DESC LIMIT 100) a)
  ) FROM auth.users u WHERE u.id = p_user;
$$;
REVOKE ALL ON FUNCTION public.admin_account_security_service(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_account_security_service(uuid) TO service_role;
;

-- >>> source: 20261006061424_905fdd5f-499b-4bd6-ac60-500a6e0842da.sql
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE INDEX IF NOT EXISTS products_deleted_at_idx ON public.products (deleted_at) WHERE deleted_at IS NULL;
;

-- >>> source: 20261006062548_589a356e-336a-4677-b33f-936e09714420.sql
CREATE TABLE public.supplier_profiles (
  user_id uuid PRIMARY KEY,
  active boolean NOT NULL DEFAULT true,
  discount_basis_points integer NOT NULL DEFAULT 0 CHECK (discount_basis_points BETWEEN 0 AND 9000),
  admin_note text,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.supplier_profiles TO authenticated;
GRANT ALL ON public.supplier_profiles TO service_role;
ALTER TABLE public.supplier_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own supplier status" ON public.supplier_profiles FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE TRIGGER supplier_profiles_updated_at BEFORE UPDATE ON public.supplier_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS restricted_user_id uuid;
ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS eligible_category_ids text[] NOT NULL DEFAULT '{}';
;

-- >>> source: 20261006070447_0b0797f3-571e-438e-ac2d-90278d62dc66.sql
CREATE TABLE public.coupon_product_rules (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  discount_cents_per_unit BIGINT NOT NULL CHECK (discount_cents_per_unit > 0),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (coupon_id, product_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupon_product_rules TO authenticated;
GRANT ALL ON public.coupon_product_rules TO service_role;
ALTER TABLE public.coupon_product_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Somente Admin gerencia regras de cupom por produto" ON public.coupon_product_rules FOR ALL TO authenticated USING (public.is_super_admin(auth.uid()) OR public.has_role(auth.uid(), 'finance_manager')) WITH CHECK (public.is_super_admin(auth.uid()) OR public.has_role(auth.uid(), 'finance_manager'));
CREATE TRIGGER coupon_product_rules_set_updated_at BEFORE UPDATE ON public.coupon_product_rules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

UPDATE public.coupons
SET description = 'Cupom pessoal do Ragnar: R$ 50,00/un no produto 213 e R$ 7,00/un no produto 214.',
    discount_kind = 'fixed',
    discount_value = 0,
    active = true
WHERE code = 'RAGNAR10' AND restricted_user_id = '358ba676-cc1c-4687-9c50-c7d5d890f95d';

INSERT INTO public.coupon_product_rules (coupon_id, product_id, discount_cents_per_unit)
SELECT c.id, 213, 5000 FROM public.coupons c WHERE c.code = 'RAGNAR10'
ON CONFLICT (coupon_id, product_id) DO UPDATE SET discount_cents_per_unit = 5000;
INSERT INTO public.coupon_product_rules (coupon_id, product_id, discount_cents_per_unit)
SELECT c.id, 214, 700 FROM public.coupons c WHERE c.code = 'RAGNAR10'
ON CONFLICT (coupon_id, product_id) DO UPDATE SET discount_cents_per_unit = 700;
;

-- >>> source: 20261006171833_aacce034-7c47-4de3-b84d-41d3f308a1ff.sql
ALTER TABLE public.analytics_events
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS device text,
  ADD COLUMN IF NOT EXISTS element text;
CREATE INDEX IF NOT EXISTS analytics_events_created_idx ON public.analytics_events (created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_session_idx ON public.analytics_events (session_id, created_at);
REVOKE ALL ON public.analytics_events FROM anon, authenticated;
GRANT ALL ON public.analytics_events TO service_role;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
;

-- >>> source: 20261006173340_d26cebca-f263-4c0a-8af3-0cc65f098b27.sql
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('purge-analytics-events-daily', '17 6 * * *', $$SELECT public.purge_analytics_events(180)$$);
REVOKE EXECUTE ON FUNCTION public.purge_analytics_events(integer) FROM PUBLIC, anon, authenticated;
;

-- >>> source: 20261006182709_9dcd80f8-630f-419c-b905-86427a1b4801.sql
ALTER TABLE public.admin_audit_log ADD COLUMN IF NOT EXISTS ip inet;
ALTER TABLE public.security_activities ADD COLUMN IF NOT EXISTS ip inet;
ALTER TABLE public.security_events ADD COLUMN IF NOT EXISTS ip inet;

-- Para gravações feitas direto pelo navegador (papéis anon/authenticated), usa o IP que a
-- infraestrutura do banco recebeu. Gravações do servidor (service_role) informam o IP explicitamente.
CREATE OR REPLACE FUNCTION public.fill_client_ip()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text; h json; v text;
BEGIN
  IF NEW.ip IS NOT NULL THEN
    v_role := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
    IF v_role IN ('anon', 'authenticated') THEN NEW.ip := NULL; ELSE RETURN NEW; END IF;
  END IF;
  v_role := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  IF v_role NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  BEGIN
    h := nullif(current_setting('request.headers', true), '')::json;
    v := coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip');
    NEW.ip := nullif(btrim(v), '')::inet;
  EXCEPTION WHEN others THEN NEW.ip := NULL;
  END;
  RETURN NEW;
END $$;

CREATE TRIGGER security_activities_fill_ip BEFORE INSERT ON public.security_activities FOR EACH ROW EXECUTE FUNCTION public.fill_client_ip();
CREATE TRIGGER security_events_fill_ip BEFORE INSERT ON public.security_events FOR EACH ROW EXECUTE FUNCTION public.fill_client_ip();
CREATE TRIGGER admin_audit_log_fill_ip BEFORE INSERT ON public.admin_audit_log FOR EACH ROW EXECUTE FUNCTION public.fill_client_ip();

-- Auditoria continua imutável; a única alteração permitida é apagar o IP (retenção).
CREATE OR REPLACE FUNCTION public.block_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.ip IS NULL AND (to_jsonb(NEW) - 'ip') = (to_jsonb(OLD) - 'ip') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'O log de auditoria é imutável.';
END $$;

CREATE OR REPLACE FUNCTION public.purge_old_ips(retention_days integer DEFAULT 180)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.admin_audit_log SET ip = NULL WHERE ip IS NOT NULL AND created_at < now() - make_interval(days => retention_days);
  UPDATE public.security_activities SET ip = NULL WHERE ip IS NOT NULL AND created_at < now() - make_interval(days => retention_days);
  UPDATE public.security_events SET ip = NULL WHERE ip IS NOT NULL AND created_at < now() - make_interval(days => retention_days);
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_old_ips(integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fill_client_ip() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('purge-old-ips-daily', '27 6 * * *', $$SELECT public.purge_old_ips(180)$$);
;

-- >>> source: 20261006182943_3e74f26e-27d1-483d-a43f-ca0d6b47d9c2.sql
-- (deferred, needs permission: see pending-column-types.sql) ALTER TABLE public.admin_audit_log ALTER COLUMN ip TYPE text USING ip::text;
-- (deferred, needs permission: see pending-column-types.sql) ALTER TABLE public.security_activities ALTER COLUMN ip TYPE text USING ip::text;
-- (deferred, needs permission: see pending-column-types.sql) ALTER TABLE public.security_events ALTER COLUMN ip TYPE text USING ip::text;
CREATE OR REPLACE FUNCTION public.fill_client_ip()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text; h json; v text;
BEGIN
  v_role := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  IF v_role IN ('anon', 'authenticated') THEN
    NEW.ip := NULL; -- nunca aceita IP informado pelo navegador
    BEGIN
      h := nullif(current_setting('request.headers', true), '')::json;
      v := coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip');
      NEW.ip := host(nullif(btrim(v), '')::inet);
    EXCEPTION WHEN others THEN NEW.ip := NULL;
    END;
  ELSIF NEW.ip IS NOT NULL THEN
    BEGIN NEW.ip := host(NEW.ip::inet); EXCEPTION WHEN others THEN NEW.ip := NULL; END;
  END IF;
  RETURN NEW;
END $$;
;

-- >>> source: 20261006183110_4edb45b7-8b8d-4af8-b40f-dee6edcc91cf.sql
CREATE OR REPLACE FUNCTION public.create_sandbox_order_service(_actor uuid, _target uuid, _product_id bigint, _quantity integer, _idempotency_key text)
RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public', 'private', 'pg_temp' AS $$
BEGIN
  -- Saldo sandbox só compra produto fictício ("[TESTE]"); produto real é recusado.
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _product_id AND name LIKE '[TESTE]%') THEN
    RAISE EXCEPTION 'SANDBOX_REAL_PRODUCT';
  END IF;
  RETURN private.create_sandbox_order(_actor,_target,_product_id,_quantity,_idempotency_key);
END $$;
;

-- >>> source: 20261006183902_b614e41d-c219-4fff-abf6-ee9c72cc5c55.sql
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
;

-- >>> source: 20261006183927_dd24336a-922d-49c3-bc3e-940e2b02eb5f.sql
REVOKE EXECUTE ON FUNCTION public.guard_product_sandbox_flag() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_inventory_environment() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_sandbox_order_service(uuid,uuid,bigint,integer,text) FROM PUBLIC, anon, authenticated;
;

-- >>> source: 20261006184521_ad206c97-85f6-4713-8bf6-eeb72dfb0ec7.sql
CREATE TABLE public.wallet_credit_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  target_user_id uuid NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000),
  environment text NOT NULL DEFAULT 'production' CHECK (environment = 'production'),
  reason text NOT NULL CHECK (length(btrim(reason)) >= 8),
  receipt_path text NOT NULL,
  receipt_sha256 text NOT NULL CHECK (receipt_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'awaiting_verification' CHECK (status IN ('awaiting_verification','payment_verified','authorized','credited','cancelled')),
  payment_verified_at timestamptz,
  payment_verified_note text,
  auth_code_hash text,
  auth_binding text,
  auth_expires_at timestamptz,
  auth_attempts int NOT NULL DEFAULT 0,
  auth_used_at timestamptz,
  ledger_entry_id uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (receipt_sha256)
);
GRANT ALL ON public.wallet_credit_requests TO service_role;
REVOKE ALL ON public.wallet_credit_requests FROM anon, authenticated;
ALTER TABLE public.wallet_credit_requests ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER wallet_credit_requests_set_updated_at BEFORE UPDATE ON public.wallet_credit_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Vínculo da autorização: admin + cliente + valor + ambiente + comprovante + solicitação.
CREATE OR REPLACE FUNCTION private.wallet_credit_binding(r public.wallet_credit_requests)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','extensions' AS $$
  SELECT encode(extensions.digest(r.id::text||'|'||r.actor_id||'|'||r.target_user_id||'|'||r.amount_cents||'|'||r.environment||'|'||r.receipt_sha256, 'sha256'), 'hex')
$$;

CREATE OR REPLACE FUNCTION public.wallet_credit_verify_payment_service(p_request uuid, p_actor uuid, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private' AS $$
DECLARE r public.wallet_credit_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.wallet_credit_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.actor_id <> p_actor THEN RAISE EXCEPTION 'NOT_REQUEST_OWNER'; END IF;
  IF r.status <> 'awaiting_verification' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF length(btrim(coalesce(p_note,''))) < 8 THEN RAISE EXCEPTION 'NOTE_REQUIRED'; END IF;
  UPDATE public.wallet_credit_requests SET status='payment_verified', payment_verified_at=now(), payment_verified_note=p_note WHERE id=r.id;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data)
  VALUES(p_actor,'wallet.credit_request.payment_verified','wallet_credit_request',r.id::text,p_note,jsonb_build_object('target_user_id',r.target_user_id,'amount_cents',r.amount_cents));
END $$;

-- Só é chamada pelo servidor depois de enviar o código pelo canal verificado do admin.
CREATE OR REPLACE FUNCTION public.wallet_credit_issue_code_service(p_request uuid, p_actor uuid, p_code_hash text, p_ttl_seconds int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private' AS $$
DECLARE r public.wallet_credit_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.wallet_credit_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.actor_id <> p_actor THEN RAISE EXCEPTION 'NOT_REQUEST_OWNER'; END IF;
  IF r.status NOT IN ('payment_verified','authorized') THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF p_code_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'INVALID_CODE_HASH'; END IF;
  UPDATE public.wallet_credit_requests SET status='authorized', auth_code_hash=p_code_hash, auth_binding=private.wallet_credit_binding(r),
    auth_expires_at=now()+make_interval(secs=>LEAST(GREATEST(p_ttl_seconds,60),600)), auth_attempts=0 WHERE id=r.id;
END $$;

-- Crédito atômico: consome a autorização e lança uma única vez.
CREATE OR REPLACE FUNCTION public.wallet_credit_execute_service(p_request uuid, p_actor uuid, p_code_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE r public.wallet_credit_requests%ROWTYPE; entry uuid;
BEGIN
  SELECT * INTO r FROM public.wallet_credit_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.status = 'credited' THEN RAISE EXCEPTION 'ALREADY_CREDITED'; END IF;
  IF r.actor_id <> p_actor THEN RAISE EXCEPTION 'NOT_REQUEST_OWNER'; END IF;
  IF r.status <> 'authorized' OR r.auth_used_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_AUTHORIZED'; END IF;
  IF r.auth_expires_at < now() THEN RAISE EXCEPTION 'CODE_EXPIRED'; END IF;
  IF r.auth_attempts >= 5 THEN RAISE EXCEPTION 'TOO_MANY_ATTEMPTS'; END IF;
  IF r.auth_binding IS DISTINCT FROM private.wallet_credit_binding(r) THEN RAISE EXCEPTION 'BINDING_MISMATCH'; END IF;
  IF r.auth_code_hash IS DISTINCT FROM p_code_hash THEN
    UPDATE public.wallet_credit_requests SET auth_attempts = auth_attempts + 1 WHERE id = r.id;
    RETURN NULL; -- código inválido (tentativa contabilizada)
  END IF;
  -- Trava final: crédito real desligado até o canal de código ser integrado e testado.
  IF coalesce((SELECT value::text FROM public.site_settings WHERE key='wallet.real_credit_enabled'),'false') <> 'true' THEN
    RAISE EXCEPTION 'REAL_CREDIT_DISABLED';
  END IF;
  entry := private.admin_adjust_wallet(p_actor, r.target_user_id, r.amount_cents, 0, r.reason, 'credit-request:'||r.id, 'production');
  UPDATE public.wallet_credit_requests SET status='credited', auth_used_at=now(), auth_code_hash=NULL, ledger_entry_id=entry WHERE id=r.id;
  RETURN entry;
END $$;

REVOKE EXECUTE ON FUNCTION public.wallet_credit_verify_payment_service(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_credit_issue_code_service(uuid,uuid,text,int) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_credit_execute_service(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_credit_verify_payment_service(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_credit_issue_code_service(uuid,uuid,text,int) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_credit_execute_service(uuid,uuid,text) TO service_role;
;

-- >>> source: 20261006185718_5d7ca131-46a8-4aad-95b4-cebb2aa22252.sql
CREATE OR REPLACE FUNCTION private.admin_adjust_wallet(_actor uuid, _target uuid, _real_delta bigint, _promo_delta bigint, _reason text, _idempotency_key text, _environment text DEFAULT 'production'::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'private', 'public', 'pg_temp'
AS $function$
DECLARE _last public.wallet_ledger%ROWTYPE; _new_real bigint; _new_promo bigint; _entry uuid; _existing uuid; _is_super boolean;
BEGIN
  _is_super := private.has_role(_actor,'super_admin');
  IF NOT private.has_permission(_actor,'finance:write') AND NOT _is_super THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  -- Sandbox: Admin com finance:write ou Super Admin creditam livremente. Produção: só Super Admin ou aprovador.
  IF _environment = 'production' AND (_real_delta > 0 OR _promo_delta > 0) AND NOT _is_super AND NOT EXISTS (SELECT 1 FROM public.finance_approvers WHERE user_id=_actor AND _environment = ANY(environments)) THEN RAISE EXCEPTION 'NOT_APPROVER'; END IF;
  IF length(trim(coalesce(_reason,''))) < 8 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  IF _real_delta=0 AND _promo_delta=0 THEN RAISE EXCEPTION 'ZERO_ADJUSTMENT'; END IF;
  IF _environment NOT IN ('production','sandbox') THEN RAISE EXCEPTION 'INVALID_ENVIRONMENT'; END IF;
  SELECT id INTO _existing FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_target::text||':'||_environment,0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id=_target AND environment=_environment ORDER BY created_at DESC,id DESC LIMIT 1;
  _new_real := coalesce(_last.real_balance_after_cents,0)+_real_delta;
  _new_promo := coalesce(_last.promo_balance_after_cents,0)+_promo_delta;
  IF _new_real<0 OR _new_promo<0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  PERFORM set_config('franco.ledger_origin','admin_adjustment',true);
  INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,metadata,environment,actor_admin_id,adjustment_reason)
  VALUES(_target,_idempotency_key,'admin_adjustment',_real_delta,_promo_delta,_new_real,_new_promo,_reason,jsonb_build_object('sandbox',_environment='sandbox'),_environment,_actor,_reason)
  ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO _entry;
  PERFORM set_config('franco.ledger_origin','',true);
  IF _entry IS NULL THEN SELECT id INTO _entry FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key; RETURN _entry; END IF;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,request_id,before_data,after_data)
  VALUES(_actor,'wallet.adjust','wallet_ledger',_entry::text,_reason,_idempotency_key,
         jsonb_build_object('real_balance_cents',coalesce(_last.real_balance_after_cents,0),'promo_balance_cents',coalesce(_last.promo_balance_after_cents,0),'environment',_environment),
         jsonb_build_object('target_user_id',_target,'real_delta',_real_delta,'promo_delta',_promo_delta,'environment',_environment,
           'kind',CASE WHEN _real_delta+_promo_delta>0 THEN 'credit' ELSE 'debit' END,
           'real_balance_cents',_new_real,'promo_balance_cents',_new_promo,'outcome','success'))
  ON CONFLICT DO NOTHING;
  RETURN _entry;
END $function$;
;

-- >>> source: 20261006190045_cf564a25-bcf0-4d67-a939-9890d3721fb6.sql
ALTER TABLE public.wallet_credit_requests
  ADD COLUMN IF NOT EXISTS payment_reference text,
  ADD COLUMN IF NOT EXISTS code_sends int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_code_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS code_channel text,
  ADD COLUMN IF NOT EXISTS code_destination_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS wallet_credit_requests_payment_ref_uniq ON public.wallet_credit_requests (lower(btrim(payment_reference))) WHERE payment_reference IS NOT NULL AND status <> 'cancelled';

-- Vínculo inclui referência de pagamento, canal e destino: trocar qualquer dado invalida o código.
CREATE OR REPLACE FUNCTION private.wallet_credit_binding(r public.wallet_credit_requests)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','extensions' AS $$
  SELECT encode(extensions.digest(r.id::text||'|'||r.actor_id||'|'||r.target_user_id||'|'||r.amount_cents||'|'||r.environment||'|'||r.receipt_sha256||'|'||coalesce(r.payment_reference,'')||'|'||coalesce(r.code_channel,'')||'|'||coalesce(r.code_destination_hash,''), 'sha256'), 'hex')
$$;

DROP FUNCTION IF EXISTS public.wallet_credit_issue_code_service(uuid,uuid,text,int);
CREATE OR REPLACE FUNCTION public.wallet_credit_issue_code_service(p_request uuid, p_actor uuid, p_code_hash text, p_ttl_seconds int, p_channel text, p_destination_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private' AS $$
DECLARE r public.wallet_credit_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.wallet_credit_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.actor_id <> p_actor THEN RAISE EXCEPTION 'NOT_REQUEST_OWNER'; END IF;
  IF r.status NOT IN ('payment_verified','authorized') THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF p_channel NOT IN ('email','whatsapp') THEN RAISE EXCEPTION 'INVALID_CHANNEL'; END IF;
  IF p_code_hash !~ '^[0-9a-f]{64}$' OR p_destination_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'INVALID_CODE_HASH'; END IF;
  IF r.last_code_sent_at IS NOT NULL AND r.last_code_sent_at > now() - interval '60 seconds' THEN RAISE EXCEPTION 'RESEND_TOO_SOON'; END IF;
  IF r.code_sends >= 5 THEN RAISE EXCEPTION 'TOO_MANY_SENDS'; END IF;
  r.code_channel := p_channel; r.code_destination_hash := p_destination_hash;
  UPDATE public.wallet_credit_requests SET status='authorized', auth_code_hash=p_code_hash, code_channel=p_channel, code_destination_hash=p_destination_hash,
    auth_binding=private.wallet_credit_binding(r), auth_expires_at=now()+make_interval(secs=>LEAST(GREATEST(p_ttl_seconds,60),600)),
    auth_attempts=0, code_sends=code_sends+1, last_code_sent_at=now() WHERE id=r.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.wallet_credit_issue_code_service(uuid,uuid,text,int,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_credit_issue_code_service(uuid,uuid,text,int,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.wallet_credit_cancel_service(p_request uuid, p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.wallet_credit_requests SET status='cancelled', auth_code_hash=NULL WHERE id=p_request AND actor_id=p_actor AND status <> 'credited';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.wallet_credit_cancel_service(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_credit_cancel_service(uuid,uuid) TO service_role;

-- Comprovante repetido não bloqueia por cancelamento: troca a restrição total por parcial.
ALTER TABLE public.wallet_credit_requests DROP CONSTRAINT IF EXISTS wallet_credit_requests_receipt_sha256_key;
CREATE UNIQUE INDEX IF NOT EXISTS wallet_credit_requests_receipt_uniq ON public.wallet_credit_requests (receipt_sha256) WHERE status <> 'cancelled';
;

-- >>> source: 20261006191042_462b6e2f-91e5-49f3-9c73-a05f05c0eb6b.sql
ALTER TABLE public.partners
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS download_url text,
  ADD COLUMN IF NOT EXISTS trial_url text,
  ADD COLUMN IF NOT EXISTS buy_url text;
ALTER TABLE public.partners
  ADD CONSTRAINT partners_https_urls CHECK (
    (logo_url IS NULL OR logo_url ~ '^https://[^\s<>"]+$') AND
    (download_url IS NULL OR download_url ~ '^https://[^\s<>"]+$') AND
    (trial_url IS NULL OR trial_url ~ '^https://[^\s<>"]+$') AND
    (buy_url IS NULL OR buy_url ~ '^https://[^\s<>"]+$') AND
    (banner_url IS NULL OR banner_url = '' OR banner_url ~ '^https://[^\s<>"]+$') AND
    (partner_url IS NULL OR partner_url = '' OR partner_url ~ '^https://[^\s<>"]+$')
  );
INSERT INTO public.partners (name, slug, status, eyebrow, headline, description, benefits, tutorial_videos, faq, sort_order)
SELECT 'Lauth', 'lauth', 'draft', 'Parceria Franco', NULL, NULL, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 2
WHERE NOT EXISTS (SELECT 1 FROM public.partners WHERE slug = 'lauth');
;

-- >>> source: 20261006191614_e4c4d85f-31ef-4b0b-b3af-317782834dc8.sql
CREATE TABLE public.support_ticket_reads (
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticket_id, user_id)
);
GRANT ALL ON public.support_ticket_reads TO service_role;
REVOKE ALL ON public.support_ticket_reads FROM anon, authenticated;
ALTER TABLE public.support_ticket_reads ENABLE ROW LEVEL SECURITY;

-- Não lido por atendente: chamado nunca aberto por ele ("new") ou com mensagem do CLIENTE posterior à última leitura ("message").
CREATE OR REPLACE FUNCTION public.support_unread_service(p_user uuid)
RETURNS TABLE(ticket_id uuid, kind text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT t.id,
         CASE WHEN r.last_read_at IS NULL THEN 'new' ELSE 'message' END
  FROM public.support_tickets t
  LEFT JOIN public.support_ticket_reads r ON r.ticket_id = t.id AND r.user_id = p_user
  WHERE (r.last_read_at IS NULL AND t.created_at > now() - interval '90 days' AND t.status <> 'closed')
     OR EXISTS (SELECT 1 FROM public.support_messages m WHERE m.ticket_id = t.id AND m.sender_kind = 'customer' AND m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz) AND r.last_read_at IS NOT NULL)
$$;
REVOKE EXECUTE ON FUNCTION public.support_unread_service(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_unread_service(uuid) TO service_role;

-- Marca lido até o instante da última mensagem carregada (mensagem chegando depois continua não lida).
CREATE OR REPLACE FUNCTION public.support_mark_read_service(p_user uuid, p_ticket uuid, p_until timestamptz)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO public.support_ticket_reads(ticket_id, user_id, last_read_at) VALUES (p_ticket, p_user, least(coalesce(p_until, now()), now()))
  ON CONFLICT (ticket_id, user_id) DO UPDATE SET last_read_at = greatest(support_ticket_reads.last_read_at, excluded.last_read_at)
$$;
REVOKE EXECUTE ON FUNCTION public.support_mark_read_service(uuid,uuid,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_mark_read_service(uuid,uuid,timestamptz) TO service_role;
;

-- >>> source: 20261006191851_04dc0cc9-7cee-4fc1-a604-148b5c76e061.sql
CREATE OR REPLACE FUNCTION public.support_mark_read_service(p_user uuid, p_ticket uuid, p_until timestamptz)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO public.support_ticket_reads(ticket_id, user_id, last_read_at) VALUES (p_ticket, p_user, coalesce(p_until, now()))
  ON CONFLICT (ticket_id, user_id) DO UPDATE SET last_read_at = greatest(support_ticket_reads.last_read_at, excluded.last_read_at)
$$;
;

-- >>> source: 20261006193242_9c52734c-dcfe-4fc8-93ea-531e9146a133.sql
CREATE OR REPLACE FUNCTION public.is_valid_cnpj(p text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE d text := regexp_replace(coalesce(p,''),'[^0-9]','','g'); w1 int[] := '{5,4,3,2,9,8,7,6,5,4,3,2}'; w2 int[] := '{6,5,4,3,2,9,8,7,6,5,4,3,2}'; s int; r int; i int;
BEGIN
  IF length(d) <> 14 OR d ~ '^(\d)\1+$' THEN RETURN false; END IF;
  s := 0; FOR i IN 1..12 LOOP s := s + substr(d,i,1)::int * w1[i]; END LOOP; r := s % 11; IF (CASE WHEN r < 2 THEN 0 ELSE 11 - r END) <> substr(d,13,1)::int THEN RETURN false; END IF;
  s := 0; FOR i IN 1..13 LOOP s := s + substr(d,i,1)::int * w2[i]; END LOOP; r := s % 11; RETURN (CASE WHEN r < 2 THEN 0 ELSE 11 - r END) = substr(d,14,1)::int;
END $$;

CREATE TABLE public.customer_identity (
  user_id uuid PRIMARY KEY,
  person_type text NOT NULL DEFAULT 'pf' CHECK (person_type IN ('pf','pj')),
  company_name text CHECK (company_name IS NULL OR length(company_name) BETWEEN 2 AND 160),
  cnpj text CHECK (cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'),
  rep_name text CHECK (rep_name IS NULL OR length(rep_name) BETWEEN 3 AND 120),
  rep_cpf text CHECK (rep_cpf IS NULL OR rep_cpf ~ '^[0-9]{11}$'),
  rep_declared_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX customer_identity_cnpj_unique ON public.customer_identity (cnpj) WHERE cnpj IS NOT NULL;
GRANT SELECT ON public.customer_identity TO authenticated;
GRANT ALL ON public.customer_identity TO service_role;
ALTER TABLE public.customer_identity ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads own identity" ON public.customer_identity FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE TRIGGER customer_identity_updated_at BEFORE UPDATE ON public.customer_identity FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Cadastro PJ: lê razão social/CNPJ dos metadados do cadastro quando o perfil nasce.
CREATE OR REPLACE FUNCTION public.capture_signup_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE meta jsonb; doc text;
BEGIN
  SELECT raw_user_meta_data INTO meta FROM auth.users WHERE id = NEW.user_id;
  IF meta->>'person_type' = 'pj' THEN
    doc := regexp_replace(coalesce(meta->>'cnpj',''),'[^0-9]','','g');
    IF public.is_valid_cnpj(doc) AND length(btrim(coalesce(meta->>'company_name',''))) BETWEEN 2 AND 160 THEN
      INSERT INTO public.customer_identity (user_id, person_type, company_name, cnpj)
      VALUES (NEW.user_id, 'pj', btrim(meta->>'company_name'), doc)
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN unique_violation THEN RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.capture_signup_identity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER profiles_capture_identity AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.capture_signup_identity();
;

-- >>> source: 20261006204811_46ac3d20-6760-4fd6-982d-9c29f7671155.sql
insert into public.site_settings (key, value, label)
values ('notion_sync', '{"paused": false, "last_success_at": null}'::jsonb, 'Sincronização Notion → BMs')
on conflict (key) do nothing;
;

-- >>> source: 20261006205132_05aa41f9-4ff6-4387-8c21-7cc9ca239d81.sql
alter table public.bm_stock add column if not exists notion_page_id text;
create unique index if not exists bm_stock_notion_page_id_key on public.bm_stock(notion_page_id) where notion_page_id is not null;
alter table public.bm_stock add column if not exists notion_synced_at timestamptz;

create table if not exists public.notion_sync_runs (
  id uuid primary key default gen_random_uuid(),
  trigger_kind text not null,
  actor_user_id uuid,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',
  added int not null default 0,
  updated int not null default 0,
  removed int not null default 0,
  conflicts int not null default 0,
  error text,
  summary jsonb not null default '{}'::jsonb
);
grant select, insert, update on public.notion_sync_runs to service_role;
alter table public.notion_sync_runs enable row level security;

create table if not exists public.notion_sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  notion_page_id text,
  notion_title text,
  bm_stock_id uuid,
  reason text not null,
  payload jsonb not null default '{}'::jsonb,
  resolved boolean not null default false,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.notion_sync_conflicts to service_role;
alter table public.notion_sync_conflicts enable row level security;
;

-- >>> source: 20261006205159_d18688e3-2f62-4f2d-bed6-61af1bbb141e.sql
-- Tabelas internas: acesso somente via service_role; nega qualquer acesso direto de usuários.
create policy "notion_sync_runs_deny_all" on public.notion_sync_runs for all to anon, authenticated using (false) with check (false);
create policy "notion_sync_conflicts_deny_all" on public.notion_sync_conflicts for all to anon, authenticated using (false) with check (false);
;

-- >>> source: 20261007062449_5e366619-a154-4df5-a3d3-397ba37a3fa0.sql
INSERT INTO public.site_settings (key, value, label) VALUES ('proxy.wallet_checkout', 'true', 'Pagamento de proxy com saldo da carteira') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
;

-- >>> source: 20261007063452_b1d11798-610d-48f9-bb83-266c06e5a153.sql
DELETE FROM public.finance_approvers WHERE user_id IN ('c4dc5b22-715a-4114-bdcd-cee364c7b66f', '381918e4-1a02-4360-a77c-a52c1142a011');
;

-- >>> source: 20261007063955_0297541d-4709-4092-b6d4-a882da94de2c.sql
GRANT EXECUTE ON FUNCTION public.proxy_customer_pay_wallet_service(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_open(uuid, uuid) TO service_role;
;
