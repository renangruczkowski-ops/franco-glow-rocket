
-- >>> source: 20260919185132_81b256dd-b6db-4eff-9113-625f88d6a608.sql
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  username text NOT NULL UNIQUE,
  email text NOT NULL,
  phone text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_username_format CHECK (username ~ '^[a-zA-Z0-9._-]{3,30}$')
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own profile"
ON public.profiles FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own profile"
ON public.profiles FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own profile"
ON public.profiles FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own profile"
ON public.profiles FOR DELETE TO authenticated
USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.update_profile_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_set_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.update_profile_updated_at();
;

-- >>> source: 20260919192210_0ba0837f-9204-4148-89cf-aa21d28c4282.sql
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, username, email, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
;

-- >>> source: 20260919192226_45d7bc82-950c-474f-9e64-1239a2fc38b0.sql
revoke execute on function public.handle_new_user() from anon, authenticated, public;
;

-- >>> source: 20260919202824_2145a31b-e309-4dbe-a840-482139f69172.sql
CREATE TABLE public.products (
  id bigint PRIMARY KEY,
  category text NOT NULL,
  platform text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  source_kind text NOT NULL DEFAULT 'own' CHECK (source_kind IN ('own','intermediated','supplier_api')),
  eligibility_group text,
  price_cents bigint NOT NULL CHECK (price_cents >= 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.products TO anon, authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can view active products" ON public.products FOR SELECT TO anon, authenticated USING (active = true);

CREATE TABLE public.customer_menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  route text NOT NULL UNIQUE,
  icon_key text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.customer_menu_items TO authenticated;
GRANT ALL ON public.customer_menu_items TO service_role;
ALTER TABLE public.customer_menu_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view active menu items" ON public.customer_menu_items FOR SELECT TO authenticated USING (active = true);

CREATE TABLE public.benefit_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  threshold_cents bigint NOT NULL CHECK (threshold_cents >= 0),
  description text NOT NULL DEFAULT '',
  image_url text,
  color_token text NOT NULL DEFAULT 'brand',
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.benefit_tiers TO authenticated;
GRANT ALL ON public.benefit_tiers TO service_role;
ALTER TABLE public.benefit_tiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view active tiers" ON public.benefit_tiers FOR SELECT TO authenticated USING (active = true);

CREATE TABLE public.tier_benefits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tier_id uuid NOT NULL REFERENCES public.benefit_tiers(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  discount_basis_points integer NOT NULL DEFAULT 0 CHECK (discount_basis_points BETWEEN 0 AND 10000),
  eligibility_group text,
  reward_name text,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.tier_benefits TO authenticated;
GRANT ALL ON public.tier_benefits TO service_role;
ALTER TABLE public.tier_benefits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view active benefits" ON public.tier_benefits FOR SELECT TO authenticated USING (active = true);

CREATE TABLE public.benefit_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  threshold_cents bigint NOT NULL CHECK (threshold_cents >= 0),
  reward_description text NOT NULL,
  image_url text,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.benefit_milestones TO authenticated;
GRANT ALL ON public.benefit_milestones TO service_role;
ALTER TABLE public.benefit_milestones ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view active milestones" ON public.benefit_milestones FOR SELECT TO authenticated USING (active = true);

CREATE TABLE public.wallet_bonus_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  minimum_deposit_cents bigint NOT NULL DEFAULT 0 CHECK (minimum_deposit_cents >= 0),
  fixed_bonus_cents bigint NOT NULL DEFAULT 0 CHECK (fixed_bonus_cents >= 0),
  bonus_basis_points integer NOT NULL DEFAULT 0 CHECK (bonus_basis_points BETWEEN 0 AND 10000),
  maximum_bonus_cents bigint CHECK (maximum_bonus_cents IS NULL OR maximum_bonus_cents >= 0),
  valid_from timestamptz,
  valid_until timestamptz,
  active boolean NOT NULL DEFAULT false,
  terms text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.wallet_bonus_campaigns TO authenticated;
GRANT ALL ON public.wallet_bonus_campaigns TO service_role;
ALTER TABLE public.wallet_bonus_campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view active wallet campaigns" ON public.wallet_bonus_campaigns FOR SELECT TO authenticated USING (active = true AND (valid_from IS NULL OR valid_from <= now()) AND (valid_until IS NULL OR valid_until >= now()));

CREATE TABLE public.payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code IN ('wallet','pix','binance_pay','paypal')),
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  gateway_configured boolean NOT NULL DEFAULT false,
  minimum_cents bigint NOT NULL DEFAULT 0 CHECK (minimum_cents >= 0),
  maximum_cents bigint CHECK (maximum_cents IS NULL OR maximum_cents >= minimum_cents),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.payment_methods TO authenticated;
GRANT ALL ON public.payment_methods TO service_role;
ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view payment methods" ON public.payment_methods FOR SELECT TO authenticated USING (true);

CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  discount_kind text NOT NULL CHECK (discount_kind IN ('fixed','percentage')),
  discount_value bigint NOT NULL CHECK (discount_value >= 0),
  minimum_order_cents bigint NOT NULL DEFAULT 0 CHECK (minimum_order_cents >= 0),
  maximum_discount_cents bigint CHECK (maximum_discount_cents IS NULL OR maximum_discount_cents >= 0),
  eligibility_groups text[] NOT NULL DEFAULT '{}',
  starts_at timestamptz,
  expires_at timestamptz,
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  max_uses_per_user integer NOT NULL DEFAULT 1 CHECK (max_uses_per_user > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.coupons TO authenticated;
GRANT ALL ON public.coupons TO service_role;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view available coupons" ON public.coupons FOR SELECT TO authenticated USING (active = true AND (starts_at IS NULL OR starts_at <= now()) AND (expires_at IS NULL OR expires_at >= now()));

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment','paid','processing','awaiting_delivery','delivered','completed','cancelled','refunded','charged_back','fraudulent')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','confirmed','failed','refunded','charged_back')),
  subtotal_cents bigint NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents bigint NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  wallet_real_used_cents bigint NOT NULL DEFAULT 0 CHECK (wallet_real_used_cents >= 0),
  wallet_promo_used_cents bigint NOT NULL DEFAULT 0 CHECK (wallet_promo_used_cents >= 0),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  loyalty_eligible_cents bigint NOT NULL DEFAULT 0 CHECK (loyalty_eligible_cents >= 0),
  benefit_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
  payment_method text CHECK (payment_method IS NULL OR payment_method IN ('wallet','pix','binance_pay','paypal')),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (discount_cents + wallet_real_used_cents + wallet_promo_used_cents <= subtotal_cents),
  CHECK (total_cents = subtotal_cents - discount_cents - wallet_real_used_cents - wallet_promo_used_cents)
);
GRANT SELECT ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own orders" ON public.orders FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  product_id bigint REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  product_description text NOT NULL DEFAULT '',
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_cents bigint NOT NULL CHECK (unit_price_cents >= 0),
  discount_cents bigint NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  eligibility_group text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.order_items TO authenticated;
GRANT ALL ON public.order_items TO service_role;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view items from their own orders" ON public.order_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

CREATE TABLE public.order_item_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'awaiting' CHECK (status IN ('awaiting','processing','available','delivered','problem')),
  delivery_reference text,
  secure_payload jsonb,
  available_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.order_item_deliveries TO authenticated;
GRANT ALL ON public.order_item_deliveries TO service_role;
ALTER TABLE public.order_item_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view deliveries from their own orders" ON public.order_item_deliveries FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.order_items i JOIN public.orders o ON o.id = i.order_id WHERE i.id = order_item_id AND o.user_id = auth.uid()));

CREATE TABLE public.wallet_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL UNIQUE,
  entry_type text NOT NULL CHECK (entry_type IN ('topup','purchase','bonus','promotional_credit','admin_adjustment','refund','reversal')),
  real_amount_cents bigint NOT NULL DEFAULT 0,
  promo_amount_cents bigint NOT NULL DEFAULT 0,
  real_balance_after_cents bigint NOT NULL CHECK (real_balance_after_cents >= 0),
  promo_balance_after_cents bigint NOT NULL CHECK (promo_balance_after_cents >= 0),
  description text NOT NULL,
  reference_type text,
  reference_id uuid,
  promotional_expires_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (real_amount_cents <> 0 OR promo_amount_cents <> 0)
);
GRANT SELECT ON public.wallet_ledger TO authenticated;
GRANT ALL ON public.wallet_ledger TO service_role;
ALTER TABLE public.wallet_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own wallet ledger" ON public.wallet_ledger FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  discount_cents bigint NOT NULL CHECK (discount_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.coupon_redemptions TO authenticated;
GRANT ALL ON public.coupon_redemptions TO service_role;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own coupon uses" ON public.coupon_redemptions FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.favorites (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);
GRANT SELECT, INSERT, DELETE ON public.favorites TO authenticated;
GRANT ALL ON public.favorites TO service_role;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own favorites" ON public.favorites FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users can add their own favorites" ON public.favorites FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can remove their own favorites" ON public.favorites FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 160),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','waiting_customer','in_progress','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.support_tickets TO authenticated;
GRANT ALL ON public.support_tickets TO service_role;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own support tickets" ON public.support_tickets FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users can open their own support tickets" ON public.support_tickets FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND status = 'open');

CREATE TABLE public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE RESTRICT,
  sender_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_kind text NOT NULL CHECK (sender_kind IN ('customer','agent','system')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.support_messages TO authenticated;
GRANT ALL ON public.support_messages TO service_role;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view messages from their own tickets" ON public.support_messages FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid()));
CREATE POLICY "Users can message their own open tickets" ON public.support_messages FOR INSERT TO authenticated WITH CHECK (sender_user_id = auth.uid() AND sender_kind = 'customer' AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid() AND t.status <> 'closed'));

CREATE TABLE public.security_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  summary text NOT NULL,
  user_agent text,
  masked_ip text,
  approximate_location text,
  status text NOT NULL DEFAULT 'success',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.security_activities TO authenticated;
GRANT ALL ON public.security_activities TO service_role;
ALTER TABLE public.security_activities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own security activity" ON public.security_activities FOR SELECT TO authenticated USING (user_id = auth.uid());

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER products_set_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER customer_menu_items_set_updated_at BEFORE UPDATE ON public.customer_menu_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER benefit_tiers_set_updated_at BEFORE UPDATE ON public.benefit_tiers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER tier_benefits_set_updated_at BEFORE UPDATE ON public.tier_benefits FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER benefit_milestones_set_updated_at BEFORE UPDATE ON public.benefit_milestones FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER wallet_bonus_campaigns_set_updated_at BEFORE UPDATE ON public.wallet_bonus_campaigns FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER payment_methods_set_updated_at BEFORE UPDATE ON public.payment_methods FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER coupons_set_updated_at BEFORE UPDATE ON public.coupons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER orders_set_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER deliveries_set_updated_at BEFORE UPDATE ON public.order_item_deliveries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER support_tickets_set_updated_at BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX orders_user_created_idx ON public.orders(user_id, created_at DESC);
CREATE INDEX order_items_order_idx ON public.order_items(order_id);
CREATE INDEX wallet_ledger_user_created_idx ON public.wallet_ledger(user_id, created_at DESC);
CREATE INDEX favorites_user_idx ON public.favorites(user_id);
CREATE INDEX security_activities_user_created_idx ON public.security_activities(user_id, created_at DESC);
CREATE INDEX support_tickets_user_created_idx ON public.support_tickets(user_id, created_at DESC);

INSERT INTO public.customer_menu_items (label, route, icon_key, sort_order) VALUES
('Início','/','home',10),('Painel','/dashboard','layout-dashboard',20),('Meus pedidos','/dashboard/pedidos','package',30),('Favoritos','/dashboard/favoritos','heart',40),('Carteira','/dashboard/carteira','wallet',50),('Mensagens/Suporte','/dashboard/suporte','messages',60),('Meu perfil','/dashboard/perfil','user',70),('Configurações','/dashboard/configuracoes','settings',80),('Segurança','/dashboard/seguranca','shield',90),('Ajuda','/dashboard/ajuda','circle-help',100);

INSERT INTO public.benefit_tiers (name, threshold_cents, description, color_token, sort_order) VALUES
('Bronze',1000000,'Primeiro nível de benefícios Franco.','bronze',10),
('Prata',2500000,'Benefícios ampliados e suporte direto.','silver',20),
('Ouro',10000000,'Acompanhamento exclusivo e condições especiais.','gold',30);

INSERT INTO public.tier_benefits (tier_id,name,description,discount_basis_points,eligibility_group,reward_name,sort_order)
SELECT id,'Benefício Bronze','Benefício ou brinde Bronze.',0,NULL,'Benefício ou brinde Bronze',10 FROM public.benefit_tiers WHERE name='Bronze'
UNION ALL SELECT id,'Desconto sem gastos','Desconto em ativos sem gastos elegíveis.',500,'sem_gastos',NULL,20 FROM public.benefit_tiers WHERE name='Bronze'
UNION ALL SELECT id,'Desconto com gastos','Desconto em ativos com gastos elegíveis.',250,'com_gastos',NULL,30 FROM public.benefit_tiers WHERE name='Bronze'
UNION ALL SELECT id,'Placa Contingência Black','Premiação do nível Prata.',0,NULL,'Placa Contingência Black',10 FROM public.benefit_tiers WHERE name='Prata'
UNION ALL SELECT id,'Suporte direto','Suporte direto com Franco.',0,NULL,NULL,20 FROM public.benefit_tiers WHERE name='Prata'
UNION ALL SELECT id,'Desconto sem gastos','Desconto em ativos sem gastos elegíveis.',1000,'sem_gastos',NULL,30 FROM public.benefit_tiers WHERE name='Prata'
UNION ALL SELECT id,'Desconto com gastos','Desconto em ativos com gastos elegíveis.',500,'com_gastos',NULL,40 FROM public.benefit_tiers WHERE name='Prata'
UNION ALL SELECT id,'Condições em quantidade','Possibilidade de condições especiais pelo atendimento.',0,NULL,NULL,50 FROM public.benefit_tiers WHERE name='Prata'
UNION ALL SELECT id,'Placa Contingência','Premiação do nível Ouro.',0,NULL,'Placa Contingência',10 FROM public.benefit_tiers WHERE name='Ouro'
UNION ALL SELECT id,'Acompanhamento exclusivo','Acompanhamento exclusivo com possibilidade de call.',0,NULL,NULL,20 FROM public.benefit_tiers WHERE name='Ouro'
UNION ALL SELECT id,'Mentoria de 30 dias','Mentoria relacionada à operação de contingência.',0,NULL,'Mentoria de 30 dias',30 FROM public.benefit_tiers WHERE name='Ouro'
UNION ALL SELECT id,'Desconto sem gastos','Desconto em ativos sem gastos elegíveis.',2000,'sem_gastos',NULL,40 FROM public.benefit_tiers WHERE name='Ouro'
UNION ALL SELECT id,'Desconto com gastos','Desconto em ativos com gastos elegíveis.',1000,'com_gastos',NULL,50 FROM public.benefit_tiers WHERE name='Ouro'
UNION ALL SELECT id,'Condições comerciais','Condições especiais em quantidade pelo atendimento.',0,NULL,NULL,60 FROM public.benefit_tiers WHERE name='Ouro';

INSERT INTO public.benefit_milestones (name,threshold_cents,reward_description,sort_order) VALUES
('Marco 10 mil',1000000,'Recompensa configurável para o marco de R$ 10.000.',10),
('Marco 25 mil',2500000,'Recompensa configurável para o marco de R$ 25.000.',20),
('Marco 50 mil',5000000,'Recompensa configurável para o marco de R$ 50.000.',30),
('Marco 100 mil',10000000,'Recompensa configurável para o marco de R$ 100.000.',40),
('Marco 200 mil',20000000,'Produto premium definido pela empresa.',50),
('Marco 300 mil',30000000,'Produto premium definido pela empresa.',60);

INSERT INTO public.payment_methods (code,name,enabled,gateway_configured,minimum_cents,sort_order) VALUES
('wallet','Carteira Franco',true,true,0,10),
('pix','PIX',false,false,500,20),
('binance_pay','Binance Pay',false,false,500,30),
('paypal','PayPal',false,false,500,40);
;

-- >>> source: 20260919204506_76d1f025-74b2-4dba-bf29-74276b0dd341.sql
DROP POLICY "Signed in users can view payment methods" ON public.payment_methods;
CREATE POLICY "Signed in users can view enabled payment methods"
ON public.payment_methods
FOR SELECT
TO authenticated
USING (enabled = true);
;

-- >>> source: 20260919212520_ed3124ca-4067-4f3b-a15d-00226fab0d85.sql
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cpf text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_cpf_format;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_cpf_format CHECK (cpf IS NULL OR cpf ~ '^[0-9]{11}$');
CREATE UNIQUE INDEX IF NOT EXISTS profiles_cpf_unique_idx ON public.profiles(cpf) WHERE cpf IS NOT NULL;

CREATE TABLE public.promotional_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eyebrow text NOT NULL DEFAULT '',
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 280),
  cta_label text NOT NULL DEFAULT 'Conferir ativos' CHECK (char_length(cta_label) BETWEEN 2 AND 40),
  destination text NOT NULL DEFAULT '/loja' CHECK (destination ~ '^/'),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.promotional_banners TO authenticated;
GRANT ALL ON public.promotional_banners TO service_role;
ALTER TABLE public.promotional_banners ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view active promotional banners" ON public.promotional_banners FOR SELECT TO authenticated USING (active = true AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at >= now()));
CREATE TRIGGER promotional_banners_set_updated_at BEFORE UPDATE ON public.promotional_banners FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.supplier_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cnpj text NOT NULL CHECK (cnpj ~ '^[0-9]{14}$'),
  legal_name text NOT NULL CHECK (char_length(legal_name) BETWEEN 2 AND 160),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','under_review','approved','rejected')),
  review_note text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id),
  UNIQUE (cnpj)
);
GRANT SELECT, INSERT ON public.supplier_applications TO authenticated;
GRANT ALL ON public.supplier_applications TO service_role;
ALTER TABLE public.supplier_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own supplier application" ON public.supplier_applications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users can submit their own supplier application" ON public.supplier_applications FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND status = 'pending' AND review_note IS NULL AND reviewed_at IS NULL);
CREATE TRIGGER supplier_applications_set_updated_at BEFORE UPDATE ON public.supplier_applications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX supplier_applications_user_idx ON public.supplier_applications(user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  insert into public.profiles (user_id, username, email, phone, cpf)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', ''),
    nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'cpf', ''), '[^0-9]', '', 'g'), '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;
;
