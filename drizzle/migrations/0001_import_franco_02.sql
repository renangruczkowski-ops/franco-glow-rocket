
-- >>> source: 20260919221623_95dbbb91-ef99-454d-9b0d-b7daba8a3569.sql
CREATE TYPE public.app_role AS ENUM ('super_admin','admin','catalog_manager','order_manager','support_agent','finance_manager','content_manager','security_manager');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role public.app_role NOT NULL,
  permission text NOT NULL CHECK (permission ~ '^[a-z_]+:[a-z_]+$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(role, permission)
);
GRANT SELECT ON public.role_permissions TO authenticated;
GRANT ALL ON public.role_permissions TO service_role;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.has_admin_access(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
$$;

CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id AND (
      ur.role = 'super_admin' OR EXISTS (
        SELECT 1 FROM public.role_permissions rp WHERE rp.role = ur.role AND rp.permission = _permission
      )
    )
  )
$$;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_admin_access(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated, service_role;

CREATE POLICY "Admins view role definitions" ON public.role_permissions FOR SELECT TO authenticated USING (public.has_admin_access(auth.uid()));
CREATE POLICY "Super admins manage roles" ON public.user_roles FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));
CREATE POLICY "Super admins manage permissions" ON public.role_permissions FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

INSERT INTO public.role_permissions(role, permission) VALUES
('admin','dashboard:read'),('admin','catalog:read'),('admin','catalog:write'),('admin','orders:read'),('admin','orders:write'),('admin','customers:read'),('admin','support:write'),('admin','content:write'),
('catalog_manager','dashboard:read'),('catalog_manager','catalog:read'),('catalog_manager','catalog:write'),
('order_manager','dashboard:read'),('order_manager','orders:read'),('order_manager','orders:write'),('order_manager','inventory:read'),
('support_agent','dashboard:read'),('support_agent','customers:read'),('support_agent','orders:read'),('support_agent','support:write'),
('finance_manager','dashboard:read'),('finance_manager','finance:read'),('finance_manager','finance:write'),('finance_manager','orders:read'),
('content_manager','dashboard:read'),('content_manager','content:write'),('content_manager','partners:write'),
('security_manager','dashboard:read'),('security_manager','security:read'),('security_manager','security:write');

CREATE TABLE public.admin_bootstrap_allowlist (
  email text PRIMARY KEY CHECK (email = lower(email)),
  intended_role public.app_role NOT NULL DEFAULT 'super_admin',
  claimed_by uuid REFERENCES auth.users(id),
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.admin_bootstrap_allowlist TO service_role;
ALTER TABLE public.admin_bootstrap_allowlist ENABLE ROW LEVEL SECURITY;
INSERT INTO public.admin_bootstrap_allowlist(email) VALUES ('matheusfrancofranco1702@gmail.com');

CREATE OR REPLACE FUNCTION public.claim_bootstrap_admin()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE _uid uuid := auth.uid(); _email text; _role public.app_role;
BEGIN
  IF _uid IS NULL OR coalesce(auth.jwt()->>'aal','aal1') <> 'aal2' THEN RAISE EXCEPTION 'MFA_REQUIRED'; END IF;
  SELECT lower(email) INTO _email FROM auth.users WHERE id=_uid AND email_confirmed_at IS NOT NULL;
  SELECT intended_role INTO _role FROM public.admin_bootstrap_allowlist WHERE email=_email AND claimed_at IS NULL FOR UPDATE;
  IF _role IS NULL THEN RETURN false; END IF;
  INSERT INTO public.user_roles(user_id,role,created_by) VALUES (_uid,_role,_uid) ON CONFLICT DO NOTHING;
  UPDATE public.admin_bootstrap_allowlist SET claimed_by=_uid,claimed_at=now() WHERE email=_email;
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION public.claim_bootstrap_admin() TO authenticated;

CREATE TABLE public.admin_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  reason text,
  before_data jsonb,
  after_data jsonb,
  request_id text,
  ip_hash text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.admin_audit_log TO authenticated;
GRANT ALL ON public.admin_audit_log TO service_role;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Auditors view admin audit" ON public.admin_audit_log FOR SELECT TO authenticated USING (public.has_permission(auth.uid(),'security:read') OR public.has_role(auth.uid(),'super_admin'));

CREATE TABLE public.site_settings (
  key text PRIMARY KEY CHECK (key ~ '^[a-z0-9_.-]+$'),
  value jsonb NOT NULL DEFAULT 'null'::jsonb,
  group_name text NOT NULL DEFAULT 'general',
  label text NOT NULL,
  is_public boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.site_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.site_settings TO authenticated;
GRANT ALL ON public.site_settings TO service_role;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public settings visible" ON public.site_settings FOR SELECT TO anon, authenticated USING (is_public=true);
CREATE POLICY "Admins view all settings" ON public.site_settings FOR SELECT TO authenticated USING (public.has_admin_access(auth.uid()));
CREATE POLICY "Content managers manage settings" ON public.site_settings FOR ALL TO authenticated USING (public.has_permission(auth.uid(),'content:write')) WITH CHECK (public.has_permission(auth.uid(),'content:write'));
INSERT INTO public.site_settings(key,value,group_name,label,is_public) VALUES
('social.instagram','"https://instagram.com/contingenciafranco"','links','Instagram',true),
('social.youtube','null','links','YouTube',true),('support.whatsapp','null','links','WhatsApp',true),('community.url','null','links','Comunidade',true),
('bms.notion_embed','null','links','Notion incorporado',true),('bms.notion_public','null','links','Notion público',true);

CREATE TABLE public.partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE, name text NOT NULL, eyebrow text, headline text, description text,
  coupon text, partner_url text, banner_url text, benefits jsonb NOT NULL DEFAULT '[]', faq jsonb NOT NULL DEFAULT '[]', tutorial_videos jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused','archived')), sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid REFERENCES auth.users(id)
);
GRANT SELECT ON public.partners TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.partners TO authenticated;
GRANT ALL ON public.partners TO service_role;
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active partners public" ON public.partners FOR SELECT TO anon, authenticated USING (status='active');
CREATE POLICY "Partner managers view all" ON public.partners FOR SELECT TO authenticated USING (public.has_permission(auth.uid(),'partners:write'));
CREATE POLICY "Partner managers write" ON public.partners FOR ALL TO authenticated USING (public.has_permission(auth.uid(),'partners:write')) WITH CHECK (public.has_permission(auth.uid(),'partners:write'));
INSERT INTO public.partners(slug,name,eyebrow,headline,description,benefits,faq,status) VALUES ('multilogin','Multilogin','Parceria Franco','Ambientes separados para uma operação mais organizada','Utilizamos e recomendamos a Multilogin para separar ambientes de navegação e organizar rotinas operacionais com mais controle.','["Organização de ambientes","Separação de rotinas","Mais controle operacional"]','[{"question":"O cupom Franco já está disponível?","answer":"A condição será publicada quando a parceria estiver ativa."}]','draft');

CREATE TABLE public.product_categories (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE, name text NOT NULL, description text, icon_key text, active boolean NOT NULL DEFAULT true, sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.product_categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_categories TO authenticated;
GRANT ALL ON public.product_categories TO service_role;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active categories public" ON public.product_categories FOR SELECT TO anon, authenticated USING(active=true);
CREATE POLICY "Catalog managers view all categories" ON public.product_categories FOR SELECT TO authenticated USING(public.has_permission(auth.uid(),'catalog:read'));
CREATE POLICY "Catalog managers write categories" ON public.product_categories FOR ALL TO authenticated USING(public.has_permission(auth.uid(),'catalog:write')) WITH CHECK(public.has_permission(auth.uid(),'catalog:write'));

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES public.product_categories(id), ADD COLUMN IF NOT EXISTS slug text, ADD COLUMN IF NOT EXISTS cost_cents integer CHECK(cost_cents IS NULL OR cost_cents>=0), ADD COLUMN IF NOT EXISTS compare_at_cents integer CHECK(compare_at_cents IS NULL OR compare_at_cents>=0), ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'own' CHECK(source_type IN ('own','supplier','api')), ADD COLUMN IF NOT EXISTS delivery_type text NOT NULL DEFAULT 'manual' CHECK(delivery_type IN ('manual','digital_stock','api')), ADD COLUMN IF NOT EXISTS attributes jsonb NOT NULL DEFAULT '{}', ADD COLUMN IF NOT EXISTS archived_at timestamptz, ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX products_slug_unique ON public.products(slug) WHERE slug IS NOT NULL;
CREATE POLICY "Catalog managers view all products" ON public.products FOR SELECT TO authenticated USING(public.has_permission(auth.uid(),'catalog:read'));
CREATE POLICY "Catalog managers create products" ON public.products FOR INSERT TO authenticated WITH CHECK(public.has_permission(auth.uid(),'catalog:write'));
CREATE POLICY "Catalog managers update products" ON public.products FOR UPDATE TO authenticated USING(public.has_permission(auth.uid(),'catalog:write')) WITH CHECK(public.has_permission(auth.uid(),'catalog:write'));

CREATE TABLE public.product_images (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id integer NOT NULL REFERENCES public.products(id) ON DELETE CASCADE, url text NOT NULL, alt_text text NOT NULL DEFAULT '', sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.product_images TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_images TO authenticated;
GRANT ALL ON public.product_images TO service_role;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public product images" ON public.product_images FOR SELECT TO anon, authenticated USING(EXISTS(SELECT 1 FROM public.products p WHERE p.id=product_id AND p.active=true AND p.archived_at IS NULL));
CREATE POLICY "Catalog managers write images" ON public.product_images FOR ALL TO authenticated USING(public.has_permission(auth.uid(),'catalog:write')) WITH CHECK(public.has_permission(auth.uid(),'catalog:write'));

CREATE TABLE public.inventory_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id integer NOT NULL REFERENCES public.products(id), label text NOT NULL, environment text NOT NULL DEFAULT 'production' CHECK(environment IN ('production','sandbox')), status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','closed')), source text NOT NULL DEFAULT 'own', created_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.inventory_batches TO service_role;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.inventory_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES public.inventory_batches(id), product_id integer NOT NULL REFERENCES public.products(id), status text NOT NULL DEFAULT 'available' CHECK(status IN ('available','reserved','sold','disabled')), secret_payload jsonb NOT NULL, fingerprint text NOT NULL UNIQUE, reserved_until timestamptz, sold_order_item_id uuid REFERENCES public.order_items(id), delivered_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.inventory_items TO service_role;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX inventory_items_available_idx ON public.inventory_items(product_id,status,reserved_until);

CREATE TABLE public.inventory_reservations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), inventory_item_id uuid NOT NULL UNIQUE REFERENCES public.inventory_items(id), order_id uuid NOT NULL REFERENCES public.orders(id), status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','consumed','expired','released')), expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.inventory_reservations TO service_role;
ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.payment_webhook_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider text NOT NULL, event_id text NOT NULL, environment text NOT NULL CHECK(environment IN ('production','sandbox')), payload_hash text NOT NULL, status text NOT NULL DEFAULT 'received' CHECK(status IN ('received','processed','ignored','failed')), error_message text, received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, UNIQUE(provider,event_id,environment)
);
GRANT ALL ON public.payment_webhook_events TO service_role;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.suppliers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), legal_name text NOT NULL, cnpj text, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','paused','blocked')), contact_name text, contact_phone text, notes text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Catalog managers view suppliers" ON public.suppliers FOR SELECT TO authenticated USING(public.has_permission(auth.uid(),'catalog:read'));
CREATE POLICY "Catalog managers write suppliers" ON public.suppliers FOR ALL TO authenticated USING(public.has_permission(auth.uid(),'catalog:write')) WITH CHECK(public.has_permission(auth.uid(),'catalog:write'));

CREATE TABLE public.api_integrations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider text NOT NULL UNIQUE, display_name text NOT NULL, status text NOT NULL DEFAULT 'not_configured' CHECK(status IN ('not_configured','sandbox','active','error','disabled')), secret_alias text, environment text NOT NULL DEFAULT 'sandbox' CHECK(environment IN ('sandbox','production')), last_checked_at timestamptz, last_error text, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.api_integrations TO authenticated;
GRANT ALL ON public.api_integrations TO service_role;
ALTER TABLE public.api_integrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins view integrations" ON public.api_integrations FOR SELECT TO authenticated USING(public.has_admin_access(auth.uid()));
CREATE POLICY "Super admins manage integrations" ON public.api_integrations FOR ALL TO authenticated USING(public.has_role(auth.uid(),'super_admin')) WITH CHECK(public.has_role(auth.uid(),'super_admin'));
INSERT INTO public.api_integrations(provider,display_name) VALUES ('proxy','Proxy'),('gmail','Gmail'),('tiktok','TikTok'),('pix','PIX'),('binance_pay','Binance Pay'),('paypal','PayPal');

CREATE TABLE public.ip_block_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ip_hash text NOT NULL, reason text NOT NULL, expires_at timestamptz, active boolean NOT NULL DEFAULT true, created_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.ip_block_rules TO authenticated;
GRANT ALL ON public.ip_block_rules TO service_role;
ALTER TABLE public.ip_block_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Security managers manage blocks" ON public.ip_block_rules FOR ALL TO authenticated USING(public.has_permission(auth.uid(),'security:write')) WITH CHECK(public.has_permission(auth.uid(),'security:write'));

CREATE TABLE public.referrals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), referrer_user_id uuid NOT NULL REFERENCES auth.users(id), referred_user_id uuid REFERENCES auth.users(id), code text NOT NULL UNIQUE, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','qualified','rewarded','cancelled')), environment text NOT NULL DEFAULT 'production' CHECK(environment IN ('production','sandbox')), created_at timestamptz NOT NULL DEFAULT now(), qualified_at timestamptz
);
GRANT SELECT ON public.referrals TO authenticated;
GRANT ALL ON public.referrals TO service_role;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own referrals" ON public.referrals FOR SELECT TO authenticated USING(referrer_user_id=auth.uid() OR referred_user_id=auth.uid());
CREATE POLICY "Admins view referrals" ON public.referrals FOR SELECT TO authenticated USING(public.has_admin_access(auth.uid()));
;

-- >>> source: 20260919221717_4f7ef156-ea34-4601-96a0-c1b733b10df4.sql
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
CREATE OR REPLACE FUNCTION private.has_admin_access(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
$$;
CREATE OR REPLACE FUNCTION private.has_permission(_user_id uuid, _permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id AND (
      ur.role = 'super_admin' OR EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role = ur.role AND rp.permission = _permission)
    )
  )
$$;
REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_admin_access(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_admin_access(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_permission(uuid, text) TO authenticated, service_role;

ALTER POLICY "Admins view role definitions" ON public.role_permissions USING (private.has_admin_access(auth.uid()));
ALTER POLICY "Super admins manage roles" ON public.user_roles USING (private.has_role(auth.uid(),'super_admin')) WITH CHECK (private.has_role(auth.uid(),'super_admin'));
ALTER POLICY "Super admins manage permissions" ON public.role_permissions USING (private.has_role(auth.uid(),'super_admin')) WITH CHECK (private.has_role(auth.uid(),'super_admin'));
ALTER POLICY "Auditors view admin audit" ON public.admin_audit_log USING (private.has_permission(auth.uid(),'security:read') OR private.has_role(auth.uid(),'super_admin'));
ALTER POLICY "Admins view integrations" ON public.api_integrations USING (private.has_admin_access(auth.uid()));
ALTER POLICY "Super admins manage integrations" ON public.api_integrations USING (private.has_role(auth.uid(),'super_admin')) WITH CHECK (private.has_role(auth.uid(),'super_admin'));
ALTER POLICY "Security managers manage blocks" ON public.ip_block_rules USING (private.has_permission(auth.uid(),'security:write')) WITH CHECK (private.has_permission(auth.uid(),'security:write'));
ALTER POLICY "Partner managers view all" ON public.partners USING (private.has_permission(auth.uid(),'partners:write'));
ALTER POLICY "Partner managers write" ON public.partners USING (private.has_permission(auth.uid(),'partners:write')) WITH CHECK (private.has_permission(auth.uid(),'partners:write'));
ALTER POLICY "Catalog managers view all categories" ON public.product_categories USING (private.has_permission(auth.uid(),'catalog:read'));
ALTER POLICY "Catalog managers write categories" ON public.product_categories USING (private.has_permission(auth.uid(),'catalog:write')) WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));
ALTER POLICY "Catalog managers write images" ON public.product_images USING (private.has_permission(auth.uid(),'catalog:write')) WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));
ALTER POLICY "Catalog managers create products" ON public.products WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));
ALTER POLICY "Catalog managers update products" ON public.products USING (private.has_permission(auth.uid(),'catalog:write')) WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));
ALTER POLICY "Catalog managers view all products" ON public.products USING (private.has_permission(auth.uid(),'catalog:read'));
ALTER POLICY "Admins view referrals" ON public.referrals USING (private.has_admin_access(auth.uid()));
ALTER POLICY "Admins view all settings" ON public.site_settings USING (private.has_admin_access(auth.uid()));
ALTER POLICY "Content managers manage settings" ON public.site_settings USING (private.has_permission(auth.uid(),'content:write')) WITH CHECK (private.has_permission(auth.uid(),'content:write'));
ALTER POLICY "Catalog managers view suppliers" ON public.suppliers USING (private.has_permission(auth.uid(),'catalog:read'));
ALTER POLICY "Catalog managers write suppliers" ON public.suppliers USING (private.has_permission(auth.uid(),'catalog:write')) WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));

REVOKE ALL ON FUNCTION public.claim_bootstrap_admin() FROM PUBLIC, anon, authenticated;
DROP FUNCTION public.claim_bootstrap_admin();
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_admin_access(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_permission(uuid, text) FROM PUBLIC, anon, authenticated;
DROP FUNCTION public.has_role(uuid, public.app_role);
DROP FUNCTION public.has_admin_access(uuid);
DROP FUNCTION public.has_permission(uuid, text);

CREATE POLICY "Bootstrap allowlist denied to clients" ON public.admin_bootstrap_allowlist FOR SELECT TO authenticated USING (false);
CREATE POLICY "Inventory batches denied to clients" ON public.inventory_batches FOR SELECT TO authenticated USING (false);
CREATE POLICY "Inventory items denied to clients" ON public.inventory_items FOR SELECT TO authenticated USING (false);
CREATE POLICY "Inventory reservations denied to clients" ON public.inventory_reservations FOR SELECT TO authenticated USING (false);
CREATE POLICY "Payment events denied to clients" ON public.payment_webhook_events FOR SELECT TO authenticated USING (false);
;

-- >>> source: 20260919221917_a0cef14e-bf6a-4e9c-93af-db1f281b5e7b.sql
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
;

-- >>> source: 20260919222001_0857c6f1-b8bf-4938-a836-c628d228f58f.sql
CREATE OR REPLACE FUNCTION public.admin_adjust_wallet_service(_actor uuid,_target uuid,_real_delta bigint,_promo_delta bigint,_reason text,_idempotency_key text,_environment text DEFAULT 'production') RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public,private,pg_temp AS $$ SELECT private.admin_adjust_wallet(_actor,_target,_real_delta,_promo_delta,_reason,_idempotency_key,_environment) $$;
REVOKE ALL ON FUNCTION public.admin_adjust_wallet_service(uuid,uuid,bigint,bigint,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_wallet_service(uuid,uuid,bigint,bigint,text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.create_sandbox_order_service(_actor uuid,_target uuid,_product_id bigint,_quantity integer,_idempotency_key text) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public,private,pg_temp AS $$ SELECT private.create_sandbox_order(_actor,_target,_product_id,_quantity,_idempotency_key) $$;
REVOKE ALL ON FUNCTION public.create_sandbox_order_service(uuid,uuid,bigint,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_sandbox_order_service(uuid,uuid,bigint,integer,text) TO service_role;
;

-- >>> source: 20260920013300_9265892e-8501-44cb-ae7f-23f94e05c628.sql
CREATE SEQUENCE IF NOT EXISTS public.products_id_seq OWNED BY public.products.id;
SELECT setval('public.products_id_seq', GREATEST((SELECT COALESCE(MAX(id),0) FROM public.products), 1));
ALTER TABLE public.products ALTER COLUMN id SET DEFAULT nextval('public.products_id_seq');
GRANT USAGE, SELECT ON SEQUENCE public.products_id_seq TO service_role;
;

-- >>> source: 20260920022337_f16b4371-0f9b-477a-9abb-e866f4ee4293.sql

-- Seed editable site settings with the values currently hardcoded in the app
INSERT INTO public.site_settings (key, group_name, label, is_public, value) VALUES
  ('social.instagram','links','Instagram',true,to_jsonb('https://instagram.com/contingenciafranco'::text)),
  ('social.youtube','links','YouTube',true,to_jsonb(''::text)),
  ('support.whatsapp','links','WhatsApp de atendimento',true,to_jsonb('https://wa.me/5547999087742'::text)),
  ('community.url','links','Comunidade no WhatsApp',true,to_jsonb('https://chat.whatsapp.com/BYeYgKoGYqkHtUF6EP9lzB'::text)),
  ('bms.notion_embed','links','Notion incorporado (BMs com Gastos)',true,to_jsonb('https://antique-appeal-c7b.notion.site/ebd//369dc30a318d80418d6df87e00d45edb?v=369dc30a318d8001b7d5000c61954f21'::text)),
  ('bms.notion_public','links','Notion público (BMs com Gastos)',true,to_jsonb('https://antique-appeal-c7b.notion.site/ebd//369dc30a318d80418d6df87e00d45edb?v=369dc30a318d8001b7d5000c61954f21'::text)),
  ('home.hero_eyebrow','home','Home — linha superior',true,to_jsonb('Marketplace de ativos digitais'::text)),
  ('home.hero_title','home','Home — título',true,to_jsonb('Sua operação pronta para'::text)),
  ('home.hero_highlight','home','Home — destaque do título',true,to_jsonb('continuar crescendo.'::text)),
  ('home.hero_subtitle','home','Home — subtítulo',true,to_jsonb('Encontre os ativos certos para anúncios, contingência e infraestrutura. Consulte o estoque e monte seu carrinho sem precisar entrar.'::text)),
  ('bms.page_title','conteudo','BMs com Gastos — título',true,to_jsonb('BMs com Gastos'::text)),
  ('bms.page_description','conteudo','BMs com Gastos — descrição',true,to_jsonb('Consulte a lista atualizada de BMs com gastos direto do nosso Notion.'::text))
ON CONFLICT (key) DO UPDATE SET
  value = COALESCE(NULLIF(public.site_settings.value, 'null'::jsonb), EXCLUDED.value),
  label = EXCLUDED.label,
  group_name = EXCLUDED.group_name,
  is_public = EXCLUDED.is_public;

-- Complete role permission matrix using the colon naming already stored
INSERT INTO public.role_permissions (role, permission)
SELECT r.role::public.app_role, p.permission
FROM (VALUES
  ('admin','dashboard:read'),('admin','catalog:read'),('admin','catalog:write'),('admin','inventory:read'),('admin','inventory:write'),
  ('admin','orders:read'),('admin','orders:write'),('admin','customers:read'),('admin','customers:write'),('admin','finance:read'),
  ('admin','finance:write'),('admin','content:write'),('admin','partners:write'),('admin','security:read'),('admin','support:write'),
  ('catalog_manager','dashboard:read'),('catalog_manager','catalog:read'),('catalog_manager','catalog:write'),('catalog_manager','inventory:read'),('catalog_manager','inventory:write'),
  ('order_manager','dashboard:read'),('order_manager','orders:read'),('order_manager','orders:write'),('order_manager','inventory:read'),('order_manager','customers:read'),
  ('finance_manager','dashboard:read'),('finance_manager','finance:read'),('finance_manager','finance:write'),('finance_manager','orders:read'),('finance_manager','customers:read'),
  ('content_manager','dashboard:read'),('content_manager','content:write'),('content_manager','catalog:read'),('content_manager','partners:write'),
  ('security_manager','dashboard:read'),('security_manager','security:read'),('security_manager','security:write'),('security_manager','customers:read'),
  ('support_agent','dashboard:read'),('support_agent','support:write'),('support_agent','customers:read'),('support_agent','orders:read')
) AS p(role, permission)
JOIN (SELECT unnest(enum_range(NULL::public.app_role))::text AS role) r ON r.role = p.role
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions rp WHERE rp.role::text = p.role AND rp.permission = p.permission
);
;

-- >>> source: 20260920031020_32090800-cb76-42d6-b535-901a015fd2ce.sql
insert into public.site_settings (key, value, group_name, label, is_public) values
  ('store.best_sellers', '""'::jsonb, 'loja', 'Mais vendidos (IDs dos produtos separados por vírgula)', true),
  ('sms.provider_status', '"inactive"'::jsonb, 'sms', 'Status da operadora de SMS (active/inactive)', true),
  ('sms.services', '""'::jsonb, 'sms', 'Serviços de SMS (separados por vírgula)', true),
  ('sms.countries', '""'::jsonb, 'sms', 'Países de SMS (separados por vírgula)', true)
on conflict (key) do nothing;
;

-- >>> source: 20260920032300_a16ea605-276c-4088-b27e-bc2047f77e7c.sql

-- Loyalty points ledger
CREATE TABLE public.loyalty_points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points integer not null,
  kind text not null default 'manual',
  description text not null default '',
  reference_type text,
  reference_id uuid,
  environment text not null default 'sandbox',
  created_by uuid,
  created_at timestamptz not null default now()
);
CREATE INDEX loyalty_points_ledger_user_idx ON public.loyalty_points_ledger(user_id, created_at desc);
GRANT SELECT ON public.loyalty_points_ledger TO authenticated;
GRANT ALL ON public.loyalty_points_ledger TO service_role;
ALTER TABLE public.loyalty_points_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view their own points" ON public.loyalty_points_ledger FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Notifications
CREATE TABLE public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null default '',
  kind text not null default 'info',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
CREATE INDEX notifications_user_idx ON public.notifications(user_id, created_at desc);
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view their own notifications" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users update their own notifications" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Customer preferences
CREATE TABLE public.customer_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_orders boolean not null default true,
  email_marketing boolean not null default false,
  whatsapp_updates boolean not null default false,
  product_alerts boolean not null default true,
  updated_at timestamptz not null default now()
);
GRANT SELECT, INSERT, UPDATE ON public.customer_preferences TO authenticated;
GRANT ALL ON public.customer_preferences TO service_role;
ALTER TABLE public.customer_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own preferences" ON public.customer_preferences FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- FAQ entries (admin editable, public)
CREATE TABLE public.faq_entries (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  category text not null default 'geral',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
GRANT SELECT ON public.faq_entries TO anon, authenticated;
GRANT ALL ON public.faq_entries TO service_role;
ALTER TABLE public.faq_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read active faq" ON public.faq_entries FOR SELECT USING (active = true);
CREATE TRIGGER faq_entries_updated_at BEFORE UPDATE ON public.faq_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Referral code on profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referral_code text;
UPDATE public.profiles SET referral_code = upper(substr(replace(user_id::text,'-',''),1,8)) WHERE referral_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_referral_code_key ON public.profiles(referral_code);

-- Support ticket extras
ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'geral',
  ADD COLUMN IF NOT EXISTS order_id uuid,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS last_reply_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz;
CREATE POLICY "Users can close their own tickets" ON public.support_tickets FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Configurable customer rules
INSERT INTO public.site_settings (key, value, group_name, label, is_public) VALUES
  ('loyalty.points_per_real', '0'::jsonb, 'loyalty', 'Pontos Franco por real gasto', true),
  ('loyalty.point_value_cents', '0'::jsonb, 'loyalty', 'Valor de cada ponto em centavos', true),
  ('loyalty.rules_text', '"As regras oficiais do programa de pontos serão publicadas em breve."'::jsonb, 'loyalty', 'Texto das regras de pontos', true),
  ('cashback.enabled', 'false'::jsonb, 'cashback', 'Cashback ativo', true),
  ('cashback.percent_by_tier', '{}'::jsonb, 'cashback', 'Percentual de cashback por nível', true),
  ('cashback.rules_text', '"O programa de cashback ainda não está configurado."'::jsonb, 'cashback', 'Texto das regras de cashback', true),
  ('referral.enabled', 'false'::jsonb, 'referral', 'Programa de indicações ativo', true),
  ('referral.reward_text', '"As recompensas por indicação serão divulgadas em breve."'::jsonb, 'referral', 'Texto de recompensa por indicação', true),
  ('support.hours_text', '"Atendimento de segunda a sexta, das 9h às 18h."'::jsonb, 'support', 'Horário de atendimento', true),
  ('support.categories', '["Pedidos","Pagamentos","Entrega","Conta","Outros"]'::jsonb, 'support', 'Categorias de atendimento', true)
ON CONFLICT (key) DO NOTHING;
;
