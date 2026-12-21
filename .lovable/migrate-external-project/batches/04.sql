
-- >>> source: 20260926083513_3ca48ca2-ecd3-4085-ab3b-121421d0dbbb.sql
CREATE TABLE IF NOT EXISTS public.proxy_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9-]{2,40}$'),
  public_name text NOT NULL,
  short_description text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  protocols text[] NOT NULL DEFAULT '{}',
  locations text[] NOT NULL DEFAULT '{}',
  min_quantity integer NOT NULL DEFAULT 1 CHECK (min_quantity >= 1),
  max_quantity integer NOT NULL DEFAULT 1 CHECK (max_quantity >= 1),
  cycle_days integer NOT NULL DEFAULT 30 CHECK (cycle_days BETWEEN 1 AND 366),
  price_cents bigint CHECK (price_cents IS NULL OR price_cents >= 0),
  currency text NOT NULL DEFAULT 'BRL',
  supplier_cost_cents bigint CHECK (supplier_cost_cents IS NULL OR supplier_cost_cents >= 0),
  supplier_sku text,
  default_devices integer NOT NULL DEFAULT 1 CHECK (default_devices >= 1),
  device_options jsonb NOT NULL DEFAULT '[]'::jsonb,
  protocol_options jsonb NOT NULL DEFAULT '[]'::jsonb,
  replacement_policy text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT false,
  featured boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  is_qa boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (max_quantity >= min_quantity)
);
GRANT ALL ON public.proxy_plans TO service_role;
ALTER TABLE public.proxy_plans ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS proxy_plans_set_updated_at ON public.proxy_plans;
CREATE TRIGGER proxy_plans_set_updated_at BEFORE UPDATE ON public.proxy_plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.proxy_purposes (
  code text PRIMARY KEY CHECK (code ~ '^[a-z0-9-]{2,40}$'),
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.proxy_purposes TO service_role;
ALTER TABLE public.proxy_purposes ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS proxy_purposes_set_updated_at ON public.proxy_purposes;
CREATE TRIGGER proxy_purposes_set_updated_at BEFORE UPDATE ON public.proxy_purposes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE SEQUENCE IF NOT EXISTS public.proxy_subscription_number_seq START 1001;
GRANT USAGE ON SEQUENCE public.proxy_subscription_number_seq TO service_role;

CREATE TABLE IF NOT EXISTS public.proxy_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint NOT NULL UNIQUE DEFAULT nextval('public.proxy_subscription_number_seq'),
  owner_id uuid NOT NULL,
  plan_id uuid REFERENCES public.proxy_plans(id),
  plan_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  location text NOT NULL,
  protocol text NOT NULL,
  purpose_code text NOT NULL,
  quantity integer NOT NULL CHECK (quantity >= 1),
  operational_quantity integer NOT NULL DEFAULT 0,
  devices integer NOT NULL DEFAULT 1,
  unit_price_cents bigint NOT NULL CHECK (unit_price_cents >= 0),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment','provisioning','provisioning_failed','active','partial','renewal_window','expired','cancelled')),
  cycle_days integer NOT NULL DEFAULT 30,
  cycle_start timestamptz,
  cycle_end timestamptz,
  auto_renew boolean NOT NULL DEFAULT false,
  auto_renew_accepted_at timestamptz,
  auto_renew_terms_version text,
  customer_note text NOT NULL DEFAULT '' CHECK (char_length(customer_note) <= 200),
  cancel_reason text,
  external_id text,
  last_sync_at timestamptz,
  sync_error text,
  environment text NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox','production')),
  is_qa boolean NOT NULL DEFAULT false,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS proxy_subscriptions_owner_idx ON public.proxy_subscriptions(owner_id, created_at DESC);
GRANT SELECT ON public.proxy_subscriptions TO authenticated;
GRANT ALL ON public.proxy_subscriptions TO service_role;
ALTER TABLE public.proxy_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owners read own proxy subscriptions" ON public.proxy_subscriptions;
CREATE POLICY "Owners read own proxy subscriptions" ON public.proxy_subscriptions FOR SELECT TO authenticated USING (auth.uid() = owner_id);
DROP TRIGGER IF EXISTS proxy_subscriptions_set_updated_at ON public.proxy_subscriptions;
CREATE TRIGGER proxy_subscriptions_set_updated_at BEFORE UPDATE ON public.proxy_subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.proxy_subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.proxy_subscriptions(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  from_status text,
  to_status text,
  description text NOT NULL DEFAULT '',
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS proxy_subscription_events_sub_idx ON public.proxy_subscription_events(subscription_id, created_at);
GRANT SELECT ON public.proxy_subscription_events TO authenticated;
GRANT ALL ON public.proxy_subscription_events TO service_role;
ALTER TABLE public.proxy_subscription_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owners read own proxy events" ON public.proxy_subscription_events;
CREATE POLICY "Owners read own proxy events" ON public.proxy_subscription_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.proxy_subscriptions s WHERE s.id = subscription_id AND s.owner_id = auth.uid()));

INSERT INTO public.proxy_purposes (code, label, sort_order) VALUES
  ('facebook-ads','Facebook Ads',10),('google-ads','Google Ads',20),('instagram','Instagram',30),('tiktok','TikTok',40),
  ('whatsapp','WhatsApp',50),('seo-serp','SEO / SERP',60),('marketplace','Marketplace',70),('ecommerce','E-commerce',80),('geral','Outro / Geral',90)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.proxy_plans (code, public_name, short_description, description, protocols, locations, min_quantity, max_quantity, cycle_days, price_cents, default_devices, device_options, protocol_options, active, sort_order, is_qa)
VALUES
  ('qa-ipv6','QA · Proxy IPv6 (fictício)','Plano de teste com valores fictícios.','Plano fictício usado apenas para testes internos. Não é vendável.', ARRAY['HTTP','HTTP + SOCKS5'], ARRAY['Brasil'], 1, 50, 30, 1000, 2,
   '[{"devices":2,"price_delta_cents":0},{"devices":5,"price_delta_cents":500}]'::jsonb, '[{"protocol":"HTTP","price_delta_cents":0},{"protocol":"HTTP + SOCKS5","price_delta_cents":200}]'::jsonb, true, 900, true),
  ('qa-ipv4','QA · Proxy IPv4 (fictício)','Plano de teste com valores fictícios.','Plano fictício usado apenas para testes internos. Não é vendável.', ARRAY['HTTP'], ARRAY['Brasil','Estados Unidos'], 1, 10, 30, 2000, 1,
   '[{"devices":1,"price_delta_cents":0}]'::jsonb, '[{"protocol":"HTTP","price_delta_cents":0}]'::jsonb, true, 910, true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.section_visibility (key, label, group_name, route, description, visible, sort_order) VALUES
  ('proxy','Proxy','Loja e páginas públicas','/proxy','Área de contratação de Proxy',false,115),
  ('dashboard.proxy','Painel · Minhas proxies','Painel do cliente','/dashboard/proxy','Assinaturas de Proxy do cliente',false,215)
ON CONFLICT (key) DO NOTHING;
;

-- >>> source: 20260926084100_851c639e-6b02-46ba-afa6-1083c882fcfa.sql
DROP POLICY IF EXISTS "No client access to proxy plans" ON public.proxy_plans;
CREATE POLICY "No client access to proxy plans" ON public.proxy_plans FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "No client access to proxy purposes" ON public.proxy_purposes;
CREATE POLICY "No client access to proxy purposes" ON public.proxy_purposes FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
;

-- >>> source: 20260926091218_6aff040e-8f76-402e-8479-fba666c222ca.sql
-- Revoga limpeza em massa de todas as tabelas públicas sem alterar linhas existentes.
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

-- Limita a abertura e atualização de chamados aos campos usados pelo cliente.
REVOKE INSERT, UPDATE ON public.support_tickets FROM anon, authenticated;
GRANT INSERT (subject, user_id, category, order_id) ON public.support_tickets TO authenticated;
GRANT UPDATE (status, closed_at, last_reply_at) ON public.support_tickets TO authenticated;

-- Mantém leitura/escrita próprias; o trigger verifica transições usando a identidade do JWT.
DROP POLICY IF EXISTS "Users can close their own tickets" ON public.support_tickets;
CREATE POLICY "Users can close or reply to their own tickets"
ON public.support_tickets FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.guard_customer_support_ticket_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_role text;
BEGIN
  v_role := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), '')
  );
  IF v_role IS DISTINCT FROM 'authenticated' THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL OR OLD.user_id IS DISTINCT FROM auth.uid() OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Chamado não pertence ao cliente.' USING ERRCODE = '42501';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'closed_at' - 'last_reply_at' - 'updated_at')
     IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'closed_at' - 'last_reply_at' - 'updated_at') THEN
    RAISE EXCEPTION 'Campos internos do chamado não podem ser alterados.' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'closed' THEN
    RAISE EXCEPTION 'Chamado encerrado não pode ser alterado pelo cliente.' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IS DISTINCT FROM 'closed' THEN
      RAISE EXCEPTION 'Cliente só pode encerrar o próprio chamado.' USING ERRCODE = '42501';
    END IF;
    NEW.closed_at := now();
    NEW.last_reply_at := OLD.last_reply_at;
  ELSE
    IF NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN
      RAISE EXCEPTION 'Data de encerramento não pode ser alterada.' USING ERRCODE = '42501';
    END IF;
    IF NEW.last_reply_at IS DISTINCT FROM OLD.last_reply_at THEN
      NEW.last_reply_at := now();
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_customer_support_ticket_update ON public.support_tickets;
CREATE TRIGGER guard_customer_support_ticket_update
BEFORE UPDATE ON public.support_tickets FOR EACH ROW
EXECUTE FUNCTION public.guard_customer_support_ticket_update();
;

-- >>> source: 20260926091239_4590602a-8d66-4a51-a41e-70b4d32de85b.sql
REVOKE EXECUTE ON FUNCTION public.guard_customer_support_ticket_update() FROM PUBLIC, anon, authenticated;
;

-- >>> source: 20260926205559_e8bc97f9-8621-451b-9ad0-e2865cd53edf.sql
DROP POLICY IF EXISTS "Super admins insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins delete roles" ON public.user_roles;
CREATE POLICY "Super admins insert roles" ON public.user_roles FOR INSERT TO authenticated WITH CHECK (private.has_role(auth.uid(), 'super_admin'::app_role));
CREATE POLICY "Super admins update roles" ON public.user_roles FOR UPDATE TO authenticated USING (private.has_role(auth.uid(), 'super_admin'::app_role)) WITH CHECK (private.has_role(auth.uid(), 'super_admin'::app_role));
CREATE POLICY "Super admins delete roles" ON public.user_roles FOR DELETE TO authenticated USING (private.has_role(auth.uid(), 'super_admin'::app_role));
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon; -- authenticated kept: the original history re-grants it later (0008)
REVOKE EXECUTE ON FUNCTION public.is_super_admin(uuid) FROM anon; -- authenticated kept: the original history re-grants it later (0008)
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO service_role;
-- Rollback: recreate policies with public.is_super_admin(auth.uid()) and GRANT EXECUTE ... TO authenticated.
;

-- >>> source: 20260926212520_da4c8a5e-59cf-4568-b4a5-e80a1220d6cc.sql
CREATE TABLE IF NOT EXISTS public.proxy_supplier_catalog (
  slug text PRIMARY KEY,
  provider text NOT NULL DEFAULT 'proxybr',
  kind text NOT NULL DEFAULT 'unknown',
  supplier_name text NOT NULL DEFAULT '',
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  cost_cents bigint,
  available boolean NOT NULL DEFAULT true,
  content_hash text NOT NULL DEFAULT '',
  fetched_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.proxy_supplier_catalog TO service_role;
REVOKE ALL ON public.proxy_supplier_catalog FROM anon, authenticated;
ALTER TABLE public.proxy_supplier_catalog ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS proxy_supplier_catalog_set_updated_at ON public.proxy_supplier_catalog;
CREATE TRIGGER proxy_supplier_catalog_set_updated_at BEFORE UPDATE ON public.proxy_supplier_catalog FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.proxy_supplier_rate_limit (
  provider text NOT NULL,
  window_start timestamptz NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, window_start)
);
GRANT ALL ON public.proxy_supplier_rate_limit TO service_role;
REVOKE ALL ON public.proxy_supplier_rate_limit FROM anon, authenticated;
ALTER TABLE public.proxy_supplier_rate_limit ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.proxy_supplier_take_slot(p_provider text, p_limit integer)
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_calls integer; v_window timestamptz := date_trunc('minute', now());
BEGIN
  INSERT INTO public.proxy_supplier_rate_limit(provider, window_start, calls) VALUES (p_provider, v_window, 1)
  ON CONFLICT (provider, window_start) DO UPDATE SET calls = proxy_supplier_rate_limit.calls + 1
  RETURNING calls INTO v_calls;
  DELETE FROM public.proxy_supplier_rate_limit WHERE provider = p_provider AND window_start < v_window - interval '10 minutes';
  IF v_calls > p_limit THEN RETURN 60 - extract(second from now())::integer; END IF;
  RETURN 0;
END; $$;
REVOKE EXECUTE ON FUNCTION public.proxy_supplier_take_slot(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_supplier_take_slot(text, integer) TO service_role;

ALTER TABLE public.proxy_plans
  ADD COLUMN IF NOT EXISTS supplier_slug text,
  ADD COLUMN IF NOT EXISTS product_kind text NOT NULL DEFAULT 'datacenter',
  ADD COLUMN IF NOT EXISTS options jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS price_source text NOT NULL DEFAULT 'manual';
CREATE UNIQUE INDEX IF NOT EXISTS proxy_plans_supplier_slug_key ON public.proxy_plans(supplier_slug) WHERE supplier_slug IS NOT NULL;
;

-- >>> source: 20260927211513_226b4b22-1c50-495b-b5e1-18b897890f6d.sql
ALTER TABLE public.proxy_supplier_catalog
  ADD COLUMN IF NOT EXISTS detail jsonb,
  ADD COLUMN IF NOT EXISTS supplier_options jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS detail_fetched_at timestamptz;

CREATE TABLE IF NOT EXISTS public.proxy_supplier_cache (
  provider text NOT NULL,
  cache_key text NOT NULL,
  body jsonb NOT NULL DEFAULT '{}'::jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (provider, cache_key)
);
GRANT ALL ON public.proxy_supplier_cache TO service_role;
REVOKE ALL ON public.proxy_supplier_cache FROM anon, authenticated;
ALTER TABLE public.proxy_supplier_cache ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.proxy_supplier_backoff (
  provider text PRIMARY KEY,
  blocked_until timestamptz NOT NULL
);
GRANT ALL ON public.proxy_supplier_backoff TO service_role;
REVOKE ALL ON public.proxy_supplier_backoff FROM anon, authenticated;
ALTER TABLE public.proxy_supplier_backoff ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.proxy_supplier_take_slot(p_provider text, p_limit integer)
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_calls integer; v_window timestamptz := date_trunc('minute', now()); v_until timestamptz;
BEGIN
  SELECT blocked_until INTO v_until FROM public.proxy_supplier_backoff WHERE provider = p_provider;
  IF v_until IS NOT NULL AND v_until > now() THEN RETURN GREATEST(1, ceil(extract(epoch from v_until - now()))::integer); END IF;
  INSERT INTO public.proxy_supplier_rate_limit(provider, window_start, calls) VALUES (p_provider, v_window, 1)
  ON CONFLICT (provider, window_start) DO UPDATE SET calls = proxy_supplier_rate_limit.calls + 1
  RETURNING calls INTO v_calls;
  DELETE FROM public.proxy_supplier_rate_limit WHERE provider = p_provider AND window_start < v_window - interval '10 minutes';
  IF v_calls > p_limit THEN RETURN 60 - extract(second from now())::integer; END IF;
  RETURN 0;
END; $$;
REVOKE EXECUTE ON FUNCTION public.proxy_supplier_take_slot(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_supplier_take_slot(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.proxy_supplier_set_backoff(p_provider text, p_seconds integer)
RETURNS void LANGUAGE sql SET search_path = public AS $$
  INSERT INTO public.proxy_supplier_backoff(provider, blocked_until)
  VALUES (p_provider, now() + make_interval(secs => LEAST(GREATEST(p_seconds, 1), 3600)))
  ON CONFLICT (provider) DO UPDATE SET blocked_until = EXCLUDED.blocked_until;
$$;
REVOKE EXECUTE ON FUNCTION public.proxy_supplier_set_backoff(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_supplier_set_backoff(text, integer) TO service_role;
;

-- >>> source: 20260928011926_525c0349-3312-4385-9759-c7452acf2200.sql

CREATE TABLE IF NOT EXISTS public.proxy_fulfillments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL UNIQUE REFERENCES public.proxy_subscriptions(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'awaiting_payment' CHECK (state IN ('awaiting_payment','payment_confirmed','purchase_authorized','purchase_in_flight','provisioned','purchase_failed','indeterminate','manual_review','compensation_pending')),
  payment_method text CHECK (payment_method IN ('wallet','pix')),
  payment_reference text,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  request_payload jsonb,
  supplier_order_uuid text,
  attempt_count integer NOT NULL DEFAULT 0,
  in_flight_since timestamptz,
  last_error_code text,
  last_error text,
  is_qa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.proxy_fulfillments TO service_role;
REVOKE ALL ON public.proxy_fulfillments FROM anon, authenticated;
ALTER TABLE public.proxy_fulfillments ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.proxy_fulfillment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fulfillment_id uuid NOT NULL REFERENCES public.proxy_fulfillments(id) ON DELETE RESTRICT,
  from_state text, to_state text NOT NULL,
  actor_user_id uuid, reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.proxy_fulfillment_events TO service_role;
REVOKE ALL ON public.proxy_fulfillment_events FROM anon, authenticated;
ALTER TABLE public.proxy_fulfillment_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.proxy_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.proxy_subscriptions(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL,
  supplier_proxy_id text NOT NULL,
  ciphertext text NOT NULL,
  iv text NOT NULL,
  key_version smallint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscription_id, supplier_proxy_id)
);
GRANT ALL ON public.proxy_credentials TO service_role;
REVOKE ALL ON public.proxy_credentials FROM anon, authenticated;
ALTER TABLE public.proxy_credentials ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.proxy_ip_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.proxy_subscriptions(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL,
  supplier_proxy_id text NOT NULL,
  ip inet, port integer,
  assigned_from timestamptz NOT NULL DEFAULT now(),
  assigned_until timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS proxy_ip_assignments_ip_idx ON public.proxy_ip_assignments (ip, assigned_from);
GRANT SELECT ON public.proxy_ip_assignments TO authenticated;
GRANT ALL ON public.proxy_ip_assignments TO service_role;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.proxy_ip_assignments FROM anon, authenticated;
ALTER TABLE public.proxy_ip_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner reads own IP timeline" ON public.proxy_ip_assignments;
CREATE POLICY "Owner reads own IP timeline" ON public.proxy_ip_assignments FOR SELECT TO authenticated USING (owner_id = auth.uid());

-- Execução única: só passa de purchase_authorized para purchase_in_flight uma vez.
CREATE OR REPLACE FUNCTION public.proxy_fulfillment_claim(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.proxy_fulfillments
     SET state = 'purchase_in_flight', in_flight_since = now(), attempt_count = attempt_count + 1, updated_at = now()
   WHERE id = p_id AND state = 'purchase_authorized';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 1 THEN
    INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, reason) VALUES (p_id, 'purchase_authorized', 'purchase_in_flight', 'claim');
  END IF;
  RETURN n = 1;
END $$;
REVOKE ALL ON FUNCTION public.proxy_fulfillment_claim(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_claim(uuid) TO service_role;
;

-- >>> source: 20260928012604_d9b06afd-0629-4072-9b8f-27d86f40f09e.sql

CREATE OR REPLACE FUNCTION public.proxy_fulfillment_open(p_subscription uuid, p_actor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.proxy_subscriptions%ROWTYPE; fid uuid;
BEGIN
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id = p_subscription;
  IF s.id IS NULL THEN RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND'; END IF;
  INSERT INTO public.proxy_fulfillments (subscription_id, owner_id, idempotency_key, amount_cents, is_qa)
  VALUES (s.id, s.owner_id, 'proxy-fulfillment:' || s.id, s.total_cents, s.is_qa)
  ON CONFLICT (subscription_id) DO NOTHING RETURNING id INTO fid;
  IF fid IS NULL THEN SELECT id INTO fid FROM public.proxy_fulfillments WHERE subscription_id = s.id; RETURN fid; END IF;
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, actor_user_id, reason) VALUES (fid, NULL, 'awaiting_payment', p_actor, 'open');
  RETURN fid;
END $$;

CREATE OR REPLACE FUNCTION public.proxy_fulfillment_pay_wallet(p_id uuid, p_actor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.proxy_fulfillments%ROWTYPE; last public.wallet_ledger%ROWTYPE; key text; entry uuid; env text := 'sandbox'; new_real bigint;
BEGIN
  SELECT * INTO f FROM public.proxy_fulfillments WHERE id = p_id FOR UPDATE;
  IF f.id IS NULL THEN RAISE EXCEPTION 'FULFILLMENT_NOT_FOUND'; END IF;
  -- Débito real desligado até decisão do proprietário.
  IF NOT f.is_qa THEN RAISE EXCEPTION 'REAL_DEBIT_DISABLED'; END IF;
  key := 'proxy-wallet:' || f.id;
  SELECT id INTO entry FROM public.wallet_ledger WHERE idempotency_key = key;
  IF entry IS NOT NULL THEN RETURN entry; END IF; -- repetição: sem novo débito
  IF f.state <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF f.amount_cents <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(f.owner_id::text || ':' || env, 0));
  SELECT * INTO last FROM public.wallet_ledger WHERE user_id = f.owner_id AND environment = env ORDER BY created_at DESC, id DESC LIMIT 1;
  new_real := coalesce(last.real_balance_after_cents, 0) - f.amount_cents;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (f.owner_id, key, 'purchase', -f.amount_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Proxy (teste)', 'proxy_fulfillment', f.id, jsonb_build_object('sandbox', true), env)
  RETURNING id INTO entry;
  UPDATE public.proxy_fulfillments SET state = 'payment_confirmed', payment_method = 'wallet', payment_reference = entry::text, updated_at = now() WHERE id = f.id;
  INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, actor_user_id, reason) VALUES (f.id, 'awaiting_payment', 'payment_confirmed', p_actor, 'wallet:' || entry);
  RETURN entry;
END $$;

REVOKE ALL ON FUNCTION public.proxy_fulfillment_open(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.proxy_fulfillment_pay_wallet(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_open(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_pay_wallet(uuid, uuid) TO service_role;
;

-- >>> source: 20260928014506_3f82a612-1a79-4520-95c1-450499bf53bc.sql
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS visible boolean NOT NULL DEFAULT true;
ALTER TABLE public.product_categories ADD COLUMN IF NOT EXISTS visible boolean NOT NULL DEFAULT true;
ALTER TABLE public.product_categories ADD COLUMN IF NOT EXISTS previous_slugs text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.track_category_slug() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.slug IS DISTINCT FROM OLD.slug AND OLD.slug IS NOT NULL THEN
    NEW.previous_slugs := array_remove(array(SELECT DISTINCT unnest(coalesce(OLD.previous_slugs,'{}') || OLD.slug)), NEW.slug);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS track_category_slug ON public.product_categories;
CREATE TRIGGER track_category_slug BEFORE UPDATE OF slug ON public.product_categories FOR EACH ROW EXECUTE FUNCTION public.track_category_slug();

CREATE OR REPLACE FUNCTION public.storefront_catalog() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object(
    'categories', coalesce((
      SELECT jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'description', c.description, 'icon_key', c.icon_key, 'sort_order', c.sort_order, 'aliases', to_jsonb(c.previous_slugs)) ORDER BY c.sort_order, c.name)
      FROM public.product_categories c WHERE c.active = true AND c.visible = true
    ), '[]'::jsonb),
    'products', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'category', coalesce(c.slug, p.category), 'platform', p.platform, 'name', p.name,
        'description', p.description, 'price_cents', p.price_cents, 'compare_at_cents', p.compare_at_cents,
        'stock', greatest(p.stock, 0), 'attributes', p.attributes, 'updated_at', p.updated_at, 'available', p.active
      ) ORDER BY p.id)
      FROM public.products p
      LEFT JOIN public.product_categories c ON c.id = p.category_id
      WHERE p.visible = true AND p.archived_at IS NULL AND (c.id IS NULL OR (c.active = true AND c.visible = true))
    ), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION public.product_is_public(_id bigint, _require_available boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.products p LEFT JOIN public.product_categories c ON c.id = p.category_id
    WHERE p.id = _id AND p.visible AND p.archived_at IS NULL AND (NOT _require_available OR p.active)
      AND (c.id IS NULL OR (c.active AND c.visible))
  )
$$;
REVOKE ALL ON FUNCTION public.product_is_public(bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.product_is_public(bigint, boolean) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Public can view active products" ON public.products;
CREATE POLICY "Public can view visible products" ON public.products FOR SELECT TO anon, authenticated
  USING (public.product_is_public(id, false));
DROP POLICY IF EXISTS "Active categories public" ON public.product_categories;
CREATE POLICY "Visible categories public" ON public.product_categories FOR SELECT TO anon, authenticated
  USING (active = true AND visible = true);
DROP POLICY IF EXISTS "Public product images" ON public.product_images;
CREATE POLICY "Public product images" ON public.product_images FOR SELECT TO anon, authenticated
  USING (public.product_is_public(product_id, false));

CREATE OR REPLACE FUNCTION public.guard_order_item_product() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.product_id IS NOT NULL AND NOT public.product_is_public(NEW.product_id, true) THEN
    RAISE EXCEPTION 'PRODUCT_NOT_PURCHASABLE' USING HINT = 'Produto oculto, indisponível ou arquivado.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_order_item_product ON public.order_items;
CREATE TRIGGER guard_order_item_product BEFORE INSERT ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.guard_order_item_product();
;

-- >>> source: 20260928014535_66e7a933-aa80-468b-9542-bb9885583cbe.sql
CREATE OR REPLACE FUNCTION private.product_is_public(_id bigint, _require_available boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.products p LEFT JOIN public.product_categories c ON c.id = p.category_id
    WHERE p.id = _id AND p.visible AND p.archived_at IS NULL AND (NOT _require_available OR p.active)
      AND (c.id IS NULL OR (c.active AND c.visible))
  )
$$;
REVOKE ALL ON FUNCTION private.product_is_public(bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.product_is_public(bigint, boolean) TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA private TO anon;

DROP POLICY IF EXISTS "Public can view visible products" ON public.products;
CREATE POLICY "Public can view visible products" ON public.products FOR SELECT TO anon, authenticated USING (private.product_is_public(id, false));
DROP POLICY IF EXISTS "Public product images" ON public.product_images;
CREATE POLICY "Public product images" ON public.product_images FOR SELECT TO anon, authenticated USING (private.product_is_public(product_id, false));

CREATE OR REPLACE FUNCTION public.guard_order_item_product() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.product_id IS NOT NULL AND NOT private.product_is_public(NEW.product_id, true) THEN
    RAISE EXCEPTION 'PRODUCT_NOT_PURCHASABLE' USING HINT = 'Produto oculto, indisponível ou arquivado.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_order_item_product() FROM PUBLIC, anon, authenticated;
DROP FUNCTION public.product_is_public(bigint, boolean);
;

-- >>> source: 20260928051908_3335aa98-7ab6-45ae-946c-6ad5ee26ce20.sql
DO $$
DECLARE c jsonb := '[{"id":"BR","label":"Brasil"},{"id":"AT","label":"Áustria"},{"id":"CA","label":"Canadá"},{"id":"CZ","label":"República Tcheca"},{"id":"FR","label":"França"},{"id":"DE","label":"Alemanha"},{"id":"HK","label":"Hong Kong"},{"id":"IN","label":"Índia"},{"id":"IL","label":"Israel"},{"id":"IT","label":"Itália"},{"id":"JP","label":"Japão"},{"id":"KR","label":"Coreia do Sul"},{"id":"LV","label":"Letônia"},{"id":"NL","label":"Holanda"},{"id":"PL","label":"Polônia"},{"id":"RO","label":"Romênia"},{"id":"SG","label":"Singapura"},{"id":"ES","label":"Espanha"},{"id":"TW","label":"Taiwan"},{"id":"TH","label":"Tailândia"},{"id":"TR","label":"Turquia"},{"id":"UA","label":"Ucrânia"},{"id":"GB","label":"Reino Unido"},{"id":"US","label":"Estados Unidos"}]'::jsonb;
BEGIN
  UPDATE public.proxy_plans SET locations = ARRAY['Brasil','Estados Unidos','Inglaterra','Portugal'] WHERE is_qa AND code IN ('qa-ipv6','qa-ipv4');
  UPDATE public.proxy_plans SET protocols = ARRAY['HTTP + SOCKS5'], protocol_options = '[{"protocol":"HTTP + SOCKS5","price_delta_cents":0}]'::jsonb WHERE is_qa AND code = 'qa-ipv4';
  UPDATE public.proxy_plans SET options = jsonb_set(options, '{countries}', c) WHERE is_qa AND code IN ('qa-isp','qa-residencial');
  UPDATE public.proxy_plans SET options = jsonb_set(options, '{operators}', (SELECT jsonb_agg(o || '{"country_id":"BR"}'::jsonb - 'country_id' || jsonb_build_object('country_id','BR')) FROM jsonb_array_elements(options->'operators') o)) WHERE is_qa AND code = 'qa-isp';
END $$;
;

-- >>> source: 20260928110402_53397e1a-3f70-40c9-8b95-e018cd23bd2f.sql
create table public.bm_stock (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text,
  price_cents bigint,
  info text not null default '',
  visible boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select on public.bm_stock to anon;
grant all on public.bm_stock to service_role;

alter table public.bm_stock enable row level security;

create policy "BMs visíveis para o público"
  on public.bm_stock for select to anon
  using (visible = true);

create trigger bm_stock_updated_at
  before update on public.bm_stock
  for each row execute function set_updated_at();
;

-- >>> source: 20260928155606_e1aa7bfe-bfa7-452b-ac37-7dc8cc067191.sql
insert into public.section_visibility(key,label,group_name,route,description,visible,sort_order,updated_by)
values('bms-notion','BMs (Notion)','Site público','/bms-notion','Menu, rodapé e prévia na Home — estoque do Notion',true,19,NULL)
on conflict (key) do nothing;
update public.section_visibility set visible=false, updated_by=NULL, updated_at=now() where key='bms-com-gastos';
-- (audit row tied to an account of the original project removed during import)
;

-- >>> source: 20260928164326_0f7e2dc9-4c7c-4b54-9c1f-e6100da1e891.sql
CREATE TABLE public.wallet_topups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed','cancelled')),
  provider text NOT NULL DEFAULT 'asaas' CHECK (provider = 'asaas'),
  provider_payment_id text UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('production','sandbox')),
  failure_reason text,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.wallet_topups TO authenticated;
GRANT ALL ON public.wallet_topups TO service_role;
ALTER TABLE public.wallet_topups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own wallet topups" ON public.wallet_topups FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE INDEX wallet_topups_user_created_idx ON public.wallet_topups(user_id, created_at DESC);
CREATE TRIGGER wallet_topups_set_updated_at BEFORE UPDATE ON public.wallet_topups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION private.confirm_wallet_topup(
  _topup_id uuid,
  _received_cents bigint,
  _provider_status text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  _topup public.wallet_topups%ROWTYPE;
  _last public.wallet_ledger%ROWTYPE;
  _new_real bigint;
BEGIN
  SELECT * INTO _topup FROM public.wallet_topups WHERE id = _topup_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF _topup.status = 'confirmed' THEN RETURN true; END IF;
  IF _topup.status <> 'pending' THEN RETURN false; END IF;
  IF _received_cents < _topup.amount_cents THEN
    UPDATE public.wallet_topups SET failure_reason = 'Valor recebido menor que o valor da recarga.' WHERE id = _topup.id;
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_topup.user_id::text || ':' || _topup.environment, 0));
  SELECT * INTO _last FROM public.wallet_ledger
    WHERE user_id = _topup.user_id AND environment = _topup.environment
    ORDER BY created_at DESC, id DESC LIMIT 1;
  _new_real := coalesce(_last.real_balance_after_cents, 0) + _topup.amount_cents;

  INSERT INTO public.wallet_ledger (
    user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents,
    real_balance_after_cents, promo_balance_after_cents, description,
    reference_type, reference_id, metadata, environment
  ) VALUES (
    _topup.user_id, 'asaas-topup:' || _topup.id::text, 'topup', _topup.amount_cents, 0,
    _new_real, coalesce(_last.promo_balance_after_cents, 0), 'Recarga PIX confirmada',
    'wallet_topup', _topup.id, jsonb_build_object('provider', 'asaas', 'provider_status', _provider_status), _topup.environment
  ) ON CONFLICT (idempotency_key) DO NOTHING;

  UPDATE public.wallet_topups
    SET status = 'confirmed', confirmed_at = coalesce(confirmed_at, now()), failure_reason = NULL
    WHERE id = _topup.id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION private.confirm_wallet_topup(uuid,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.confirm_wallet_topup(uuid,bigint,text) TO service_role;
;

-- >>> source: 20260928164535_64694f0b-6e6e-4abe-b6b7-165949f578fa.sql
CREATE OR REPLACE FUNCTION public.confirm_wallet_topup_service(
  _topup_id uuid,
  _received_cents bigint,
  _provider_status text
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
  SELECT private.confirm_wallet_topup(_topup_id, _received_cents, _provider_status)
$$;
REVOKE ALL ON FUNCTION public.confirm_wallet_topup_service(uuid,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_wallet_topup_service(uuid,bigint,text) TO service_role;
;

-- >>> source: 20260928220904_d49656cb-12d5-48ee-8698-09b3d7eb4e1e.sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  requested_name text := coalesce(nullif(btrim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1));
  candidate text := requested_name;
  conflicting_constraint text;
  attempt integer;
BEGIN
  FOR attempt IN 0..9 LOOP
    BEGIN
      INSERT INTO public.profiles (user_id, username, email, phone, cpf)
      VALUES (
        new.id,
        candidate,
        new.email,
        coalesce(new.raw_user_meta_data->>'phone', ''),
        nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'cpf', ''), '[^0-9]', '', 'g'), '')
      )
      ON CONFLICT (user_id) DO NOTHING;
      RETURN new;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS conflicting_constraint = CONSTRAINT_NAME;
      IF conflicting_constraint <> 'profiles_username_key' THEN
        RAISE;
      END IF;
      candidate := left(requested_name, 20) || '_' || substr(md5(new.id::text || ':' || attempt::text), 1, 8);
    END;
  END LOOP;
  RAISE EXCEPTION 'Unable to allocate a unique profile username';
END;
$$;
;

-- >>> source: 20260928222940_1339684b-f881-4a6d-9064-278fcecfe5b6.sql
CREATE TABLE public.proxy_connection_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.proxy_subscriptions(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  supplier_proxy_id text NOT NULL,
  ok boolean NOT NULL,
  exit_ip text,
  latency_ms integer,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX proxy_connection_tests_sub_idx ON public.proxy_connection_tests (subscription_id, created_at DESC);
GRANT SELECT ON public.proxy_connection_tests TO authenticated;
GRANT ALL ON public.proxy_connection_tests TO service_role;
ALTER TABLE public.proxy_connection_tests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads own proxy tests" ON public.proxy_connection_tests FOR SELECT TO authenticated USING (owner_id = auth.uid());
CREATE POLICY "Admins read proxy tests" ON public.proxy_connection_tests FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
;
