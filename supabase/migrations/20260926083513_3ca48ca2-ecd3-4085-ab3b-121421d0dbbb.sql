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