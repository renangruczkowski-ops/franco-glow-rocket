
-- >>> source: 20260920032328_228bda39-7b37-4b70-a015-79083f29c727.sql

ALTER TABLE public.profiles ALTER COLUMN referral_code SET DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));

INSERT INTO public.faq_entries (question, answer, category, sort_order) VALUES
 ('Como acompanho meu pedido?','Acesse Meus pedidos no painel da sua conta. Cada pedido mostra o status de pagamento, processamento e entrega em tempo real.','Pedidos',1),
 ('Como funciona a Carteira Franco?','A carteira separa saldo real (recargas confirmadas) de crédito promocional. O saldo só é liberado após a confirmação oficial do pagamento.','Carteira',2),
 ('Como falo com o atendimento?','Abra um atendimento em Mensagens e suporte. Você acompanha as respostas dentro do próprio painel.','Atendimento',3),
 ('Meus dados estão seguros?','Sim. Utilizamos autenticação segura, registro de atividades e verificação de sessões. Você pode revisar tudo em Segurança.','Conta',4)
ON CONFLICT DO NOTHING;
;

-- >>> source: 20260920035707_91ea7fde-73a3-4332-b012-1f7217150dc5.sql
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  event TEXT NOT NULL,
  session_id TEXT,
  user_id UUID,
  page TEXT,
  entity_type TEXT,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  referrer TEXT,
  environment TEXT NOT NULL DEFAULT 'production'
);
CREATE INDEX IF NOT EXISTS analytics_events_created_at_idx ON public.analytics_events (created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_event_idx ON public.analytics_events (event, created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_session_idx ON public.analytics_events (session_id);
GRANT ALL ON public.analytics_events TO service_role;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
INSERT INTO public.role_permissions (role, permission) VALUES ('admin', 'analytics:read') ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.purge_analytics_events(retention_days INT DEFAULT 180)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE removed INTEGER;
BEGIN
  DELETE FROM public.analytics_events WHERE created_at < now() - make_interval(days => retention_days);
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;
;

-- >>> source: 20260920035749_1dedffe0-8f67-482a-b005-1599584608cb.sql
REVOKE EXECUTE ON FUNCTION public.purge_analytics_events(INT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.purge_analytics_events(INT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.purge_analytics_events(INT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.purge_analytics_events(INT) TO service_role;
;

-- >>> source: 20260920040622_914316f2-fa7b-46da-8092-1350a4e0289a.sql
INSERT INTO public.role_permissions (role, permission)
SELECT v.role::public.app_role, v.permission FROM (VALUES
  ('admin','cms:read'), ('admin','cms:write'),
  ('super_admin','cms:read'), ('super_admin','cms:write')
) AS v(role, permission)
ON CONFLICT DO NOTHING;
;

-- >>> source: 20260920042242_2ab3ba0a-e725-460f-8501-1b02843e42e0.sql
ALTER TABLE public.inventory_items DROP CONSTRAINT IF EXISTS inventory_items_status_check;
ALTER TABLE public.inventory_items ADD CONSTRAINT inventory_items_status_check CHECK (status = ANY (ARRAY['available','reserved','sold','disabled','invalid','blocked','refunded']));

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  product_id integer not null references public.products(id),
  batch_id uuid references public.inventory_batches(id),
  from_status text,
  to_status text not null,
  order_id uuid references public.orders(id),
  actor_user_id uuid,
  reason text,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS inventory_movements_item_idx ON public.inventory_movements(inventory_item_id, created_at desc);
CREATE INDEX IF NOT EXISTS inventory_movements_product_idx ON public.inventory_movements(product_id, created_at desc);
GRANT ALL ON public.inventory_movements TO service_role;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Inventory movements denied to clients" ON public.inventory_movements FOR SELECT TO authenticated USING (false);

CREATE OR REPLACE FUNCTION public.reserve_inventory_items_service(p_product_id integer, p_quantity integer, p_order_id uuid, p_minutes integer DEFAULT 20)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ids uuid[]; v_count integer; v_expires timestamptz := now() + make_interval(mins => greatest(p_minutes, 1));
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  SELECT array_agg(id) INTO v_ids FROM (
    SELECT id FROM public.inventory_items
    WHERE product_id = p_product_id AND status = 'available'
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_quantity
  ) s;
  v_count := coalesce(array_length(v_ids, 1), 0);
  IF v_count < p_quantity THEN RAISE EXCEPTION 'Estoque insuficiente para o produto %', p_product_id; END IF;
  UPDATE public.inventory_items SET status = 'reserved', reserved_until = v_expires WHERE id = ANY(v_ids);
  INSERT INTO public.inventory_reservations (inventory_item_id, order_id, status, expires_at)
  SELECT unnest(v_ids), p_order_id, 'active', v_expires
  ON CONFLICT (inventory_item_id) DO UPDATE SET order_id = excluded.order_id, status = 'active', expires_at = excluded.expires_at;
  INSERT INTO public.inventory_movements (inventory_item_id, product_id, batch_id, from_status, to_status, order_id, reason)
  SELECT i.id, i.product_id, i.batch_id, 'available', 'reserved', p_order_id, 'reserva automática'
  FROM public.inventory_items i WHERE i.id = ANY(v_ids);
  RETURN v_count;
END; $$;
REVOKE ALL ON FUNCTION public.reserve_inventory_items_service(integer, integer, uuid, integer) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.expire_inventory_reservations_service()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ids uuid[]; 
BEGIN
  SELECT array_agg(inventory_item_id) INTO v_ids FROM public.inventory_reservations WHERE status = 'active' AND expires_at < now();
  IF v_ids IS NULL THEN RETURN 0; END IF;
  UPDATE public.inventory_reservations SET status = 'expired' WHERE inventory_item_id = ANY(v_ids) AND status = 'active';
  INSERT INTO public.inventory_movements (inventory_item_id, product_id, batch_id, from_status, to_status, reason)
  SELECT i.id, i.product_id, i.batch_id, i.status, 'available', 'reserva expirada'
  FROM public.inventory_items i WHERE i.id = ANY(v_ids) AND i.status = 'reserved';
  UPDATE public.inventory_items SET status = 'available', reserved_until = NULL WHERE id = ANY(v_ids) AND status = 'reserved';
  RETURN coalesce(array_length(v_ids, 1), 0);
END; $$;
REVOKE ALL ON FUNCTION public.expire_inventory_reservations_service() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.deliver_inventory_item_service(p_order_item_id uuid, p_environment text DEFAULT 'production')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_existing uuid; v_item record; v_order uuid; v_product integer; v_delivery uuid;
BEGIN
  SELECT id INTO v_existing FROM public.order_item_deliveries WHERE order_item_id = p_order_item_id AND status = 'delivered';
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;
  SELECT oi.order_id, oi.product_id INTO v_order, v_product FROM public.order_items oi WHERE oi.id = p_order_item_id;
  IF v_order IS NULL THEN RAISE EXCEPTION 'Item de pedido inexistente'; END IF;
  SELECT i.* INTO v_item FROM public.inventory_items i
    JOIN public.inventory_reservations r ON r.inventory_item_id = i.id
   WHERE r.order_id = v_order AND r.status = 'active' AND i.product_id = v_product AND i.status = 'reserved'
   ORDER BY i.created_at FOR UPDATE OF i SKIP LOCKED LIMIT 1;
  IF v_item.id IS NULL THEN RAISE EXCEPTION 'Nenhuma unidade reservada disponível para entrega'; END IF;
  UPDATE public.inventory_items SET status = 'sold', sold_order_item_id = p_order_item_id, delivered_at = now(), reserved_until = NULL WHERE id = v_item.id;
  UPDATE public.inventory_reservations SET status = 'consumed' WHERE inventory_item_id = v_item.id;
  INSERT INTO public.order_item_deliveries (order_item_id, status, delivery_reference, secure_payload, available_at, delivered_at, environment, inventory_item_id)
  VALUES (p_order_item_id, 'delivered', v_item.fingerprint, v_item.secret_payload, now(), now(), p_environment, v_item.id)
  ON CONFLICT (order_item_id) DO UPDATE SET status = 'delivered', delivery_reference = excluded.delivery_reference,
    secure_payload = excluded.secure_payload, available_at = now(), delivered_at = now(), inventory_item_id = excluded.inventory_item_id
  RETURNING id INTO v_delivery;
  INSERT INTO public.inventory_movements (inventory_item_id, product_id, batch_id, from_status, to_status, order_id, reason)
  VALUES (v_item.id, v_item.product_id, v_item.batch_id, 'reserved', 'sold', v_order, 'entrega do pedido');
  RETURN v_delivery;
END; $$;
REVOKE ALL ON FUNCTION public.deliver_inventory_item_service(uuid, text) FROM public, anon, authenticated;

INSERT INTO public.role_permissions (role, permission)
SELECT r::app_role, p FROM (VALUES ('super_admin'),('admin')) AS roles(r), (VALUES ('inventory:reveal')) AS perms(p)
ON CONFLICT DO NOTHING;
;

-- >>> source: 20260920042641_b578cd75-57ab-44b3-8e61-3d672f796240.sql
GRANT EXECUTE ON FUNCTION public.reserve_inventory_items_service(integer, integer, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_inventory_reservations_service() TO service_role;
GRANT EXECUTE ON FUNCTION public.deliver_inventory_item_service(uuid, text) TO service_role;
;

-- >>> source: 20260920042714_0b00e840-2412-4b25-8fc2-6b2c382cc545.sql
-- (grant to reserved role removed during import)

;

-- >>> source: 20260920042802_6c369214-f4c2-40b3-95c3-a00fd4c97e05.sql
CREATE TABLE IF NOT EXISTS public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null,
  from_status text,
  to_status text,
  description text,
  actor_user_id uuid,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS order_events_order_idx ON public.order_events(order_id, created_at desc);
GRANT SELECT ON public.order_events TO authenticated;
GRANT ALL ON public.order_events TO service_role;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view events from their own orders" ON public.order_events FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_events.order_id AND o.user_id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  method text not null,
  amount_cents bigint not null default 0,
  status text not null default 'pending' CHECK (status = ANY (ARRAY['pending','confirmed','failed','cancelled','refunded'])),
  external_reference text,
  failure_reason text,
  environment text not null default 'production' CHECK (environment = ANY (ARRAY['production','sandbox'])),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS payment_attempts_order_idx ON public.payment_attempts(order_id, created_at desc);
GRANT ALL ON public.payment_attempts TO service_role;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Payment attempts denied to clients" ON public.payment_attempts FOR SELECT TO authenticated USING (false);
CREATE TRIGGER payment_attempts_set_updated_at BEFORE UPDATE ON public.payment_attempts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
;

-- >>> source: 20260920043103_e943ad1c-54c2-429f-a53b-eb3f0fd85abc.sql
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS assigned_to uuid;

CREATE TABLE IF NOT EXISTS public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  body text not null,
  author_user_id uuid not null,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS customer_notes_user_idx ON public.customer_notes(user_id, created_at desc);
GRANT ALL ON public.customer_notes TO service_role;
ALTER TABLE public.customer_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Customer notes denied to clients" ON public.customer_notes FOR SELECT TO authenticated USING (false);

CREATE TABLE IF NOT EXISTS public.customer_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tag text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (user_id, tag)
);
GRANT ALL ON public.customer_tags TO service_role;
ALTER TABLE public.customer_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Customer tags denied to clients" ON public.customer_tags FOR SELECT TO authenticated USING (false);

CREATE TABLE IF NOT EXISTS public.support_quick_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
GRANT SELECT ON public.support_quick_replies TO authenticated;
GRANT ALL ON public.support_quick_replies TO service_role;
ALTER TABLE public.support_quick_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Quick replies denied to clients" ON public.support_quick_replies FOR SELECT TO authenticated USING (false);
CREATE TRIGGER support_quick_replies_set_updated_at BEFORE UPDATE ON public.support_quick_replies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.role_permissions (role, permission)
SELECT r::app_role, p FROM (VALUES ('super_admin'),('admin')) AS roles(r), (VALUES ('support:read'),('support:write'),('customers:notes')) AS perms(p)
ON CONFLICT DO NOTHING;
;

-- >>> source: 20260920043635_ee2224aa-883e-423d-9341-62e3cba501ac.sql
ALTER TABLE public.api_integrations
  ADD COLUMN IF NOT EXISTS markup_basis_points integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS timeout_ms integer NOT NULL DEFAULT 15000,
  ADD COLUMN IF NOT EXISTS rate_limit_per_minute integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS notes text;

CREATE TABLE IF NOT EXISTS public.integration_logs (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid references public.api_integrations(id) on delete cascade,
  provider text not null,
  operation text not null,
  outcome text not null CHECK (outcome = ANY (ARRAY['success','failure','timeout','rate_limited'])),
  duration_ms integer,
  message text,
  environment text not null default 'production' CHECK (environment = ANY (ARRAY['production','sandbox'])),
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS integration_logs_provider_idx ON public.integration_logs(provider, created_at desc);
GRANT ALL ON public.integration_logs TO service_role;
ALTER TABLE public.integration_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Integration logs denied to clients" ON public.integration_logs FOR SELECT TO authenticated USING (false);

INSERT INTO public.role_permissions (role, permission)
SELECT r::app_role, p FROM (VALUES ('super_admin'),('admin')) AS roles(r), (VALUES ('integrations:read'),('integrations:write'),('suppliers:review')) AS perms(p)
ON CONFLICT DO NOTHING;
;

-- >>> source: 20260920044556_b5723a10-703a-44ca-bd8d-76e1aa65975d.sql
CREATE OR REPLACE FUNCTION public.block_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'O log de auditoria é imutável.';
END;
$$;

DROP TRIGGER IF EXISTS admin_audit_log_immutable ON public.admin_audit_log;
CREATE TRIGGER admin_audit_log_immutable
  BEFORE UPDATE OR DELETE ON public.admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.block_audit_mutation();

CREATE TABLE IF NOT EXISTS public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  kind text not null,
  severity text not null default 'info' CHECK (severity = ANY (ARRAY['info','warning','critical'])),
  description text,
  ip_hash text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS security_events_created_idx ON public.security_events(created_at desc);
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Security events denied to clients" ON public.security_events FOR SELECT TO authenticated USING (false);
;

-- >>> source: 20260920044620_469a6e99-9343-4ba2-a871-981cf3a98d99.sql
REVOKE EXECUTE ON FUNCTION public.block_audit_mutation() FROM PUBLIC, anon, authenticated;
;

-- >>> source: 20260920044804_3b2e055c-1134-4f46-a0a5-2a2208fed1bf.sql
INSERT INTO public.site_settings (key, value, group_name, label, is_public) VALUES
  ('system.maintenance_mode', to_jsonb('false'::text), 'sistema', 'Modo manutenção (mostra aviso no site)', true),
  ('system.maintenance_message', to_jsonb('Estamos em manutenção rápida. Algumas áreas podem ficar indisponíveis.'::text), 'sistema', 'Mensagem de manutenção', true),
  ('flags.checkout_enabled', to_jsonb('true'::text), 'sistema', 'Finalização de compra habilitada', true),
  ('flags.sms_enabled', to_jsonb('true'::text), 'sistema', 'Compra de SMS habilitada', true),
  ('flags.referral_enabled', to_jsonb('true'::text), 'sistema', 'Programa de indicação habilitado', true)
ON CONFLICT (key) DO NOTHING;
;

-- >>> source: 20260920203157_045c67bb-12b8-4d44-b1a3-18503761ec20.sql
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_qa_account boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.guard_profile_qa_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_qa_account IS DISTINCT FROM OLD.is_qa_account
     AND auth.uid() IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.user_roles r
       WHERE r.user_id = auth.uid() AND r.role = 'super_admin'::public.app_role
     ) THEN
    RAISE EXCEPTION 'Only super admins can change is_qa_account';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_profile_qa_flag ON public.profiles;
CREATE TRIGGER guard_profile_qa_flag
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_qa_flag();

UPDATE public.profiles p
SET is_qa_account = true
FROM auth.users u
WHERE u.id = p.user_id
  AND u.email IN ('qa.cliente@francoqa.dev','qa.admin@francoqa.dev','qa.superadmin@francoqa.dev');

INSERT INTO public.admin_audit_log (actor_user_id, action, entity_type, entity_id, reason, after_data)
SELECT u.id, 'qa.onboarding_bypass', 'profiles', u.id::text,
       'Liberação de contas exclusivas de QA/sandbox (sem CPF/celular reais)',
       jsonb_build_object('is_qa_account', true, 'email', u.email)
FROM auth.users u
WHERE u.email IN ('qa.cliente@francoqa.dev','qa.admin@francoqa.dev','qa.superadmin@francoqa.dev');
;

-- >>> source: 20260920203215_a2dc068e-c36d-44c7-b5c4-efafde926e30.sql
REVOKE EXECUTE ON FUNCTION public.guard_profile_qa_flag() FROM PUBLIC, anon, authenticated;
;

-- >>> source: 20260921173722_b0f40431-13c9-4f41-91b2-f7b116875477.sql
-- P1 FRANCO-QA-001: escrita em user_roles restrita a super administradores.
-- Reversível: veja o bloco de rollback comentado ao final.

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'super_admin'::public.app_role);
$$;

DROP POLICY IF EXISTS "Super admins manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins delete roles" ON public.user_roles;

CREATE POLICY "Super admins insert roles"
ON public.user_roles FOR INSERT TO authenticated
WITH CHECK (public.is_super_admin(auth.uid()));

CREATE POLICY "Super admins update roles"
ON public.user_roles FOR UPDATE TO authenticated
USING (public.is_super_admin(auth.uid()))
WITH CHECK (public.is_super_admin(auth.uid()));

CREATE POLICY "Super admins delete roles"
ON public.user_roles FOR DELETE TO authenticated
USING (public.is_super_admin(auth.uid()));

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

-- ROLLBACK (manual):
-- DROP POLICY IF EXISTS "Super admins insert roles" ON public.user_roles;
-- DROP POLICY IF EXISTS "Super admins update roles" ON public.user_roles;
-- DROP POLICY IF EXISTS "Super admins delete roles" ON public.user_roles;
-- DROP FUNCTION IF EXISTS public.is_super_admin(uuid);
;

-- >>> source: 20260921173741_06d0fa32-c4f4-4057-abec-613964835a56.sql
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated, service_role;
;

-- >>> source: 20260921175217_c286c939-2e67-49f1-aa9b-1c26ccfb7e15.sql
-- Regressão P1: gestão de papéis exclusiva do super_admin + endurecimento das funções de checagem.
-- Rollback manual descrito ao final.

-- 1) Permissão dedicada, exclusiva do super_admin.
DELETE FROM public.role_permissions WHERE permission = 'admin_roles:write' AND role <> 'super_admin'::public.app_role;
INSERT INTO public.role_permissions (role, permission)
SELECT 'super_admin'::public.app_role, 'admin_roles:write'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'super_admin'::public.app_role AND permission = 'admin_roles:write'
);

-- 2) has_role: SECURITY DEFINER necessário para as políticas, mas sem permitir
-- enumerar papéis de terceiros. Só responde sobre o próprio usuário, ou quando
-- chamado por um super_admin, ou por processos sem sessão (service_role).
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR _user_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.user_roles sr WHERE sr.user_id = auth.uid() AND sr.role = 'super_admin'::public.app_role)
    THEN EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = _user_id AND ur.role = _role)
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR _user_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.user_roles sr WHERE sr.user_id = auth.uid() AND sr.role = 'super_admin'::public.app_role)
    THEN EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = _user_id AND ur.role = 'super_admin'::public.app_role)
    ELSE false
  END;
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated, service_role;

-- ROLLBACK (manual):
-- DELETE FROM public.role_permissions WHERE permission = 'admin_roles:write';
-- (e reaplicar a versão anterior das funções has_role/is_super_admin da migration 20260921173722)
;

-- >>> source: 20260921182928_560fdaf0-f868-465b-b5af-d2e1954ebdf9.sql
-- P2.1 Categorias canônicas derivadas dos próprios produtos (idempotente)
INSERT INTO public.product_categories (slug, name, description, active, sort_order)
SELECT p.category AS slug,
       initcap(replace(p.category, '-', ' ')) AS name,
       'Categoria gerada a partir do catálogo atual.' AS description,
       true,
       row_number() OVER (ORDER BY p.category) * 10
FROM (SELECT DISTINCT category FROM public.products WHERE category IS NOT NULL AND btrim(category) <> '') p
ON CONFLICT (slug) DO NOTHING;

UPDATE public.products pr
SET category_id = pc.id
FROM public.product_categories pc
WHERE pc.slug = pr.category
  AND (pr.category_id IS NULL OR pr.category_id <> pc.id);

-- ROLLBACK (manual):
-- UPDATE public.products SET category_id = NULL;
-- DELETE FROM public.product_categories WHERE description = 'Categoria gerada a partir do catálogo atual.';
;

-- >>> source: 20260921183048_015addb9-d19e-4490-a035-d3b88b0f165e.sql
-- P2.5 Idempotência do histórico financeiro
-- 1) Limpa duplicados existentes de wallet.adjust (mantém o mais antigo por lançamento)
ALTER TABLE public.admin_audit_log DISABLE TRIGGER USER;
DELETE FROM public.admin_audit_log a
USING public.admin_audit_log b
WHERE a.action = 'wallet.adjust'
  AND b.action = 'wallet.adjust'
  AND a.entity_id = b.entity_id
  AND a.entity_id IS NOT NULL
  AND a.id > b.id;
ALTER TABLE public.admin_audit_log ENABLE TRIGGER USER;

-- 2) Um evento canônico por lançamento
CREATE UNIQUE INDEX IF NOT EXISTS admin_audit_log_wallet_adjust_unique
  ON public.admin_audit_log (entity_id)
  WHERE action = 'wallet.adjust';

-- 3) Função registra auditoria apenas quando o lançamento é realmente criado
CREATE OR REPLACE FUNCTION private.admin_adjust_wallet(
  _actor uuid, _target uuid, _real_delta bigint, _promo_delta bigint,
  _reason text, _idempotency_key text, _environment text DEFAULT 'production')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $fn$
DECLARE _last public.wallet_ledger%ROWTYPE; _new_real bigint; _new_promo bigint; _entry uuid; _existing uuid;
BEGIN
  IF NOT private.has_permission(_actor,'finance:write') AND NOT private.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF length(trim(coalesce(_reason,''))) < 8 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  IF _real_delta=0 AND _promo_delta=0 THEN RAISE EXCEPTION 'ZERO_ADJUSTMENT'; END IF;
  IF _environment NOT IN ('production','sandbox') THEN RAISE EXCEPTION 'INVALID_ENVIRONMENT'; END IF;

  SELECT id INTO _existing FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key;
  IF _existing IS NOT NULL THEN
    RETURN _existing; -- repetição da mesma solicitação: nenhum novo lançamento, nenhum novo evento
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_target::text||':'||_environment,0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id=_target AND environment=_environment ORDER BY created_at DESC,id DESC LIMIT 1;
  _new_real := coalesce(_last.real_balance_after_cents,0)+_real_delta;
  _new_promo := coalesce(_last.promo_balance_after_cents,0)+_promo_delta;
  IF _new_real<0 OR _new_promo<0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;

  INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,metadata,environment,actor_admin_id,adjustment_reason)
  VALUES(_target,_idempotency_key,'admin_adjustment',_real_delta,_promo_delta,_new_real,_new_promo,_reason,jsonb_build_object('sandbox',_environment='sandbox'),_environment,_actor,_reason)
  ON CONFLICT(idempotency_key) DO NOTHING
  RETURNING id INTO _entry;

  IF _entry IS NULL THEN
    SELECT id INTO _entry FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key;
    RETURN _entry;
  END IF;

  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,request_id,after_data)
  VALUES(_actor,'wallet.adjust','wallet_ledger',_entry::text,_reason,_idempotency_key,
         jsonb_build_object('target_user_id',_target,'real_delta',_real_delta,'promo_delta',_promo_delta,'environment',_environment,'outcome','success'))
  ON CONFLICT DO NOTHING;
  RETURN _entry;
END
$fn$;

-- ROLLBACK (manual):
-- DROP INDEX IF EXISTS public.admin_audit_log_wallet_adjust_unique;
-- (restaurar versão anterior de private.admin_adjust_wallet)
;

-- >>> source: 20260921183121_8270f2cc-1155-4fde-9fe1-f8dd4bb8e0f9.sql
-- P2.4 Atividades de segurança: gravação própria
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='security_activities'
      AND policyname='Users can record their own security activity'
  ) THEN
    CREATE POLICY "Users can record their own security activity"
      ON public.security_activities FOR INSERT TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

GRANT SELECT, INSERT ON public.security_activities TO authenticated;
GRANT ALL ON public.security_activities TO service_role;

CREATE INDEX IF NOT EXISTS security_activities_user_created_idx
  ON public.security_activities (user_id, created_at DESC);

-- ROLLBACK (manual):
-- DROP POLICY IF EXISTS "Users can record their own security activity" ON public.security_activities;
-- REVOKE INSERT ON public.security_activities FROM authenticated;
-- DROP INDEX IF EXISTS public.security_activities_user_created_idx;
;

-- >>> source: 20260926064425_7a5e682c-21bd-43a6-9ba7-ef5ab54c195e.sql
-- P3: idempotência de webhooks de pagamento por event_id.
-- Idempotente: usa IF NOT EXISTS. Não altera dados existentes (verificado: sem duplicados).
-- Rollback manual: DROP INDEX IF EXISTS public.payment_webhook_events_event_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS payment_webhook_events_event_id_key
  ON public.payment_webhook_events (event_id);
;

-- >>> source: 20260926070159_4b15b910-78f5-4387-bb46-9d6adf192eeb.sql
CREATE TABLE IF NOT EXISTS public.section_visibility (
  key text PRIMARY KEY,
  label text NOT NULL,
  group_name text NOT NULL,
  route text,
  description text,
  visible boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.section_visibility TO anon, authenticated;
GRANT ALL ON public.section_visibility TO service_role;
ALTER TABLE public.section_visibility ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Visibility is public" ON public.section_visibility;
CREATE POLICY "Visibility is public" ON public.section_visibility FOR SELECT TO anon, authenticated USING (true);
DROP TRIGGER IF EXISTS section_visibility_set_updated_at ON public.section_visibility;
CREATE TRIGGER section_visibility_set_updated_at BEFORE UPDATE ON public.section_visibility FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
INSERT INTO public.section_visibility (key,label,group_name,route,description,sort_order) VALUES
 ('loja','Loja','Site público','/loja','Menu, rodapé, busca e plataformas da Home',10),
 ('bms-com-gastos','BMs com Gastos','Site público','/bms-com-gastos','Menu, rodapé e prévia de estoque na Home',20),
 ('mais-vendidos','Mais vendidos','Site público','/mais-vendidos','Menu, rodapé e seção da Home',30),
 ('sms','SMS','Site público','/sms','Menu "Mais" e menu móvel',40),
 ('email-temporario','E-mail Temporário','Site público','/email-temporario','Menu e rodapé',50),
 ('conteudos-gratuitos','Conteúdos Gratuitos','Site público','/conteudos-gratuitos','Menu, rodapé e /conteudos',60),
 ('mentorias','Mentorias','Site público','/mentorias','Menu e rodapé',70),
 ('ferramentas','Ferramentas','Site público','/ferramentas','Menu e rodapé',80),
 ('parcerias','Parcerias','Site público','/parcerias','Menu, rodapé e páginas de parceiros',90),
 ('venda-conosco','Venda conosco','Site público','/venda-conosco','Menu, rodapé e chamada na Home',100),
 ('link.youtube','Link do YouTube','Links externos',NULL,'Menu "Mais", menu móvel e rodapé',110),
 ('link.instagram','Link do Instagram','Links externos',NULL,'Cabeçalho e rodapé',120),
 ('link.comunidade','Link da Comunidade','Links externos',NULL,'Rodapé',130),
 ('dashboard.favoritos','Favoritos','Painel do cliente','/dashboard/favoritos','Menu do painel e menu da conta',200),
 ('dashboard.carteira','Carteira','Painel do cliente','/dashboard/carteira','Menu do painel e menu da conta',210),
 ('dashboard.beneficios','Benefícios','Painel do cliente','/dashboard/beneficios','Menu do painel',220),
 ('dashboard.indique-e-ganhe','Indique e Ganhe','Painel do cliente','/dashboard/indique-e-ganhe','Menu do painel',230),
 ('dashboard.cashback','Cashback','Painel do cliente','/dashboard/cashback','Menu do painel',240),
 ('dashboard.premiacoes','Pontos e premiações','Painel do cliente','/dashboard/premiacoes','Menu do painel',250),
 ('dashboard.fornecedor','Sou fornecedor','Painel do cliente','/dashboard/fornecedor','Menu do painel',260)
ON CONFLICT (key) DO NOTHING;
-- Rollback: DROP TABLE IF EXISTS public.section_visibility;
;

-- >>> source: 20260926074526_e2f8603a-fffb-4129-89d9-7a56cd4895e4.sql
-- Vitrine pública: somente colunas editoriais seguras (sem custo, fornecedor ou origem).
-- Rollback: DROP FUNCTION IF EXISTS public.storefront_catalog();
CREATE OR REPLACE FUNCTION public.storefront_catalog()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'categories', coalesce((
      SELECT jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'description', c.description, 'icon_key', c.icon_key, 'sort_order', c.sort_order) ORDER BY c.sort_order, c.name)
      FROM public.product_categories c WHERE c.active = true
    ), '[]'::jsonb),
    'products', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'category', coalesce(c.slug, p.category), 'platform', p.platform, 'name', p.name,
        'description', p.description, 'price_cents', p.price_cents, 'compare_at_cents', p.compare_at_cents,
        'stock', greatest(p.stock, 0), 'attributes', p.attributes, 'updated_at', p.updated_at
      ) ORDER BY p.id)
      FROM public.products p
      LEFT JOIN public.product_categories c ON c.id = p.category_id
      WHERE p.active = true AND p.archived_at IS NULL AND (c.id IS NULL OR c.active = true)
    ), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.storefront_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.storefront_catalog() TO anon, authenticated, service_role;
;

-- >>> source: 20260926074551_3a5211bf-a244-44eb-9cfd-48d15587daf1.sql
REVOKE EXECUTE ON FUNCTION public.storefront_catalog() FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.storefront_catalog() TO service_role;
;

-- >>> source: 20260926075227_a26bde3a-74d7-4098-9997-813229ed535b.sql
-- Protege campos internos de public.profiles (P0 segurança). Reversível: ver rollback no relatório.
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT INSERT (user_id, username, email, phone, cpf, display_name, avatar_url) ON public.profiles TO authenticated;
GRANT UPDATE (username, display_name, phone, avatar_url, cpf) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

DROP POLICY IF EXISTS "Users can delete their own profile" ON public.profiles;

CREATE OR REPLACE FUNCTION public.guard_profile_internal_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW; -- service_role / triggers internos (signup, Admin) seguem livres
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = NEW.user_id;
    NEW.email := coalesce(v_email, NEW.email);
    NEW.account_status := 'active';
    NEW.blocked_at := NULL;
    NEW.blocked_reason := NULL;
    NEW.is_qa_account := false;
    NEW.referral_code := NULL;
  ELSE
    NEW.user_id := OLD.user_id; NEW.email := OLD.email; NEW.created_at := OLD.created_at;
    NEW.account_status := OLD.account_status; NEW.blocked_at := OLD.blocked_at;
    NEW.blocked_reason := OLD.blocked_reason; NEW.is_qa_account := OLD.is_qa_account;
    NEW.referral_code := OLD.referral_code;
  END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.guard_profile_internal_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_profile_internal_fields ON public.profiles;
CREATE TRIGGER guard_profile_internal_fields
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_internal_fields();
;

-- >>> source: 20260926075316_4997a3c3-fc57-4dc4-b838-ae4392fa64dd.sql
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM anon, authenticated;
REVOKE SELECT ON public.profiles FROM anon;
;

-- >>> source: 20260926075511_d92922ee-0306-4713-8a16-0678cb3111cc.sql
-- Corrige detecção do chamador: dentro de SECURITY DEFINER current_user é o dono da função.
-- Usa o papel do JWT da requisição (PostgREST), que não muda com SECURITY DEFINER.
CREATE OR REPLACE FUNCTION public.guard_profile_internal_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text; v_role text;
BEGIN
  v_role := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), '')
  );
  -- Sem JWT (trigger de cadastro, jobs internos) ou service_role (servidor Admin): livre.
  IF v_role IS NULL OR v_role NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = NEW.user_id;
    NEW.email := coalesce(v_email, NEW.email);
    NEW.account_status := 'active';
    NEW.blocked_at := NULL;
    NEW.blocked_reason := NULL;
    NEW.is_qa_account := false;
    NEW.referral_code := NULL;
  ELSE
    NEW.user_id := OLD.user_id; NEW.email := OLD.email; NEW.created_at := OLD.created_at;
    NEW.account_status := OLD.account_status; NEW.blocked_at := OLD.blocked_at;
    NEW.blocked_reason := OLD.blocked_reason; NEW.is_qa_account := OLD.is_qa_account;
    NEW.referral_code := OLD.referral_code;
  END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.guard_profile_internal_fields() FROM PUBLIC, anon, authenticated;
;

-- >>> source: 20260926075753_17a21493-a2cb-4c15-9a26-52261a780e62.sql
CREATE TABLE IF NOT EXISTS public.home_hero_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eyebrow text NOT NULL CHECK (char_length(eyebrow) BETWEEN 1 AND 60),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 300),
  cta_label text NOT NULL DEFAULT 'Conferir ativos' CHECK (char_length(cta_label) BETWEEN 1 AND 40),
  category_slug text NOT NULL DEFAULT '' CHECK (char_length(category_slug) <= 60),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.home_hero_banners TO anon, authenticated;
GRANT ALL ON public.home_hero_banners TO service_role;
ALTER TABLE public.home_hero_banners ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active home banners are public" ON public.home_hero_banners;
CREATE POLICY "Active home banners are public" ON public.home_hero_banners
  FOR SELECT TO anon, authenticated USING (active = true);
DROP TRIGGER IF EXISTS home_hero_banners_set_updated_at ON public.home_hero_banners;
CREATE TRIGGER home_hero_banners_set_updated_at BEFORE UPDATE ON public.home_hero_banners
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.home_hero_banners (eyebrow, title, body, category_slug, sort_order)
SELECT * FROM (VALUES
  ('Meta Ads', 'Estruturas prontas para escalar', 'Perfis, BMs e páginas selecionados para diferentes operações.', 'facebook', 1),
  ('Google Ads', 'Contas com e sem histórico', 'Escolha a opção ideal e confira a disponibilidade em tempo real.', 'google', 2),
  ('TikTok', 'TikTok Ads e Shop', 'Ativos verificados para colocar sua próxima campanha em movimento.', 'tiktok', 3),
  ('Infraestrutura', 'Proxies e e-mails', 'A base que sua operação precisa, reunida em um só lugar.', 'proxy', 4)
) v(eyebrow, title, body, category_slug, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.home_hero_banners);
;

-- >>> source: 20260926080904_1300715f-b99e-452e-aa24-95fa16f6a4ac.sql
INSERT INTO public.site_settings (key, value, group_name, label, is_public) VALUES
('home.seo_title', to_jsonb('Franco Contingência | Ativos digitais a pronta entrega'::text), 'home', 'Home — título no Google (SEO)', true),
('home.seo_description', to_jsonb('Marketplace de ativos para Facebook, Google Ads, TikTok, WhatsApp, proxies e e-mails.'::text), 'home', 'Home — descrição no Google (SEO)', true),
('home.og_title', to_jsonb('Franco Contingência | Operação sem parar'::text), 'home', 'Home — título ao compartilhar', true),
('home.og_description', to_jsonb('Escolha seus ativos digitais e compre com praticidade.'::text), 'home', 'Home — descrição ao compartilhar', true),
('home.assets_eyebrow', to_jsonb('ATIVOS QUE TEMOS'::text), 'home', 'Home — seção plataformas: linha superior', true),
('home.assets_title', to_jsonb('Escolha a plataforma'::text), 'home', 'Home — seção plataformas: título', true),
('home.assets_subtitle', to_jsonb('Contas digitais por plataforma, prontas para comprar.'::text), 'home', 'Home — seção plataformas: subtítulo', true),
('home.bestsellers_eyebrow', to_jsonb('MAIS PROCURADOS'::text), 'home', 'Home — Mais vendidos: linha superior', true),
('home.bestsellers_title', to_jsonb('Mais vendidos'::text), 'home', 'Home — Mais vendidos: título', true),
('home.supplier_eyebrow', to_jsonb('PARCERIA COMERCIAL'::text), 'home', 'Home — chamada fornecedor: linha superior', true),
('home.supplier_title', to_jsonb('Tem ativos para fornecer?'::text), 'home', 'Home — chamada fornecedor: título', true),
('home.supplier_body', to_jsonb('Envie sua empresa para análise e conheça a futura operação de parceiros Franco.'::text), 'home', 'Home — chamada fornecedor: texto', true),
('home.supplier_cta', to_jsonb('Venda conosco'::text), 'home', 'Home — chamada fornecedor: botão', true),
('footer.tagline', to_jsonb('Ativos e recursos para manter sua operação em movimento.'::text), 'rodape', 'Rodapé — frase da marca', true),
('footer.copyright', to_jsonb('© 2026 Franco Contingência. Todos os direitos reservados.'::text), 'rodape', 'Rodapé — direitos autorais', true),
('product.price_note', to_jsonb('Entrega feita na sua conta Franco e no e-mail cadastrado após a confirmação do pagamento.'::text), 'produto', 'Produto — aviso abaixo dos botões de compra', true),
('product.card1_title', to_jsonb('Pagamento simples'::text), 'produto', 'Produto — quadro 1: título', true),
('product.card1_text', to_jsonb('Finalize a compra com a conta Franco e receba o acesso.'::text), 'produto', 'Produto — quadro 1: texto', true),
('product.card2_title', to_jsonb('Entrega rápida'::text), 'produto', 'Produto — quadro 2: título', true),
('product.card2_text', to_jsonb('Dados enviados na sua conta e no e-mail cadastrado.'::text), 'produto', 'Produto — quadro 2: texto', true),
('product.card3_title', to_jsonb('Suporte BR'::text), 'produto', 'Produto — quadro 3: título', true),
('product.card3_text', to_jsonb('Dúvidas? Fale com a Franco pelo Instagram ou suporte.'::text), 'produto', 'Produto — quadro 3: texto', true),
('product.about_title', to_jsonb('Sobre este produto'::text), 'produto', 'Produto — título da seção de detalhes', true),
('product.attribute_suffix', to_jsonb('característica confirmada antes da entrega.'::text), 'produto', 'Produto — complemento de cada característica', true),
('product.delivery_line', to_jsonb('Entrega digital feita na sua conta Franco e no e-mail cadastrado.'::text), 'produto', 'Produto — linha de entrega na lista', true),
('product.digital_note', to_jsonb('Produto digital. Após a compra, o acesso fica disponível na sua conta Franco Contingência e é enviado para o e-mail cadastrado.'::text), 'produto', 'Produto — parágrafo final dos detalhes', true),
('product.related_eyebrow', to_jsonb('Você também pode gostar'::text), 'produto', 'Produto — relacionados: linha superior', true),
('product.related_subtitle', to_jsonb('Outros ativos populares na mesma categoria'::text), 'produto', 'Produto — relacionados: subtítulo', true),
('product.unavailable', to_jsonb('Este produto não está mais disponível.'::text), 'produto', 'Produto — aviso de indisponível', true)
ON CONFLICT (key) DO NOTHING;
;
