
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
