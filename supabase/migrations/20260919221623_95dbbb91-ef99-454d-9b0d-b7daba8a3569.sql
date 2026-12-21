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