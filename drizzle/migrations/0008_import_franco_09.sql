
-- >>> source: 0029_wallet_pay_order_sandbox_super_admin.sql
CREATE OR REPLACE FUNCTION public.wallet_pay_order_service(p_order uuid, p_user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private, pg_temp AS $$
DECLARE o public.orders%ROWTYPE; v_key text; entry uuid; last public.wallet_ledger%ROWTYPE; new_real bigint; ref text; src text;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF o.id IS NULL OR o.user_id <> p_user THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF NOT public.has_role(p_user, 'super_admin') THEN RAISE EXCEPTION 'WALLET_PAY_NOT_ALLOWED'; END IF;
  IF o.payment_method <> 'wallet' THEN RAISE EXCEPTION 'INVALID_METHOD'; END IF;
  v_key := 'order-wallet:' || o.id;
  SELECT wl.id INTO entry FROM public.wallet_ledger wl WHERE wl.idempotency_key = v_key;
  IF entry IS NOT NULL THEN RETURN 'already_paid'; END IF;
  IF o.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF o.total_cents <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  -- Saldo real primeiro; sem saldo real suficiente, Super Admin pode usar o saldo de teste (pedido marcado como teste).
  FOREACH src IN ARRAY ARRAY[o.environment, 'sandbox'] LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(o.user_id::text || ':' || src, 0));
    SELECT * INTO last FROM public.wallet_ledger wl WHERE wl.user_id = o.user_id AND wl.environment = src ORDER BY wl.created_at DESC, wl.id DESC LIMIT 1;
    new_real := coalesce(last.real_balance_after_cents, 0) - o.total_cents;
    EXIT WHEN new_real >= 0;
  END LOOP;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (o.user_id, v_key, 'purchase', -o.total_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Pedido #' || o.order_number, 'order', o.id, jsonb_build_object('order_environment', o.environment), src)
  RETURNING id INTO entry;
  IF src <> o.environment THEN
    UPDATE public.orders SET benefit_snapshot = coalesce(benefit_snapshot, '{}'::jsonb) || jsonb_build_object('test_purchase', true, 'paid_with', 'sandbox_wallet') WHERE id = o.id;
    INSERT INTO public.order_events (order_id, event_type, description, actor_user_id)
    VALUES (o.id, 'test_purchase', 'Compra de teste do Super Admin paga com saldo de teste (sem dinheiro real).', p_user);
  END IF;
  ref := 'wallet:' || entry;
  INSERT INTO public.payment_attempts (order_id, method, amount_cents, status, external_reference, environment)
  VALUES (o.id, 'wallet', o.total_cents, 'pending', ref, o.environment);
  RETURN private.pix_confirm_order(o.id, ref, o.total_cents, CASE WHEN src <> o.environment THEN 'saldo de teste' ELSE 'saldo da carteira' END);
END $$;
REVOKE ALL ON FUNCTION public.wallet_pay_order_service(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_pay_order_service(uuid, uuid) TO service_role;
;

-- >>> source: 0030_wallet_pay_sandbox_order_env.sql
CREATE OR REPLACE FUNCTION public.wallet_pay_order_service(p_order uuid, p_user uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE o public.orders%ROWTYPE; v_key text; entry uuid; last public.wallet_ledger%ROWTYPE; new_real bigint; ref text; src text; orig_env text; all_sandbox boolean;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF o.id IS NULL OR o.user_id <> p_user THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF NOT public.has_role(p_user, 'super_admin') THEN RAISE EXCEPTION 'WALLET_PAY_NOT_ALLOWED'; END IF;
  IF o.payment_method <> 'wallet' THEN RAISE EXCEPTION 'INVALID_METHOD'; END IF;
  v_key := 'order-wallet:' || o.id;
  SELECT wl.id INTO entry FROM public.wallet_ledger wl WHERE wl.idempotency_key = v_key;
  IF entry IS NOT NULL THEN RETURN 'already_paid'; END IF;
  IF o.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF o.total_cents <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  orig_env := o.environment;
  SELECT bool_and(coalesce(p.is_sandbox,false)) INTO all_sandbox FROM public.order_items oi JOIN public.products p ON p.id = oi.product_id WHERE oi.order_id = o.id;
  FOREACH src IN ARRAY ARRAY[o.environment, 'sandbox'] LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(o.user_id::text || ':' || src, 0));
    SELECT * INTO last FROM public.wallet_ledger wl WHERE wl.user_id = o.user_id AND wl.environment = src ORDER BY wl.created_at DESC, wl.id DESC LIMIT 1;
    new_real := coalesce(last.real_balance_after_cents, 0) - o.total_cents;
    EXIT WHEN new_real >= 0;
  END LOOP;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (o.user_id, v_key, 'purchase', -o.total_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Pedido #' || o.order_number, 'order', o.id, jsonb_build_object('order_environment', o.environment), src)
  RETURNING id INTO entry;
  IF src = 'sandbox' AND coalesce(all_sandbox,false) AND o.environment <> 'sandbox' THEN
    -- Pedido só com produtos de teste pago com saldo de teste: o pedido vira teste para a entrega sandbox ocorrer.
    UPDATE public.orders SET environment = 'sandbox' WHERE id = o.id;
    o.environment := 'sandbox';
  END IF;
  IF src <> orig_env THEN
    UPDATE public.orders SET benefit_snapshot = coalesce(benefit_snapshot, '{}'::jsonb) || jsonb_build_object('test_purchase', true, 'paid_with', 'sandbox_wallet') WHERE id = o.id;
    INSERT INTO public.order_events (order_id, event_type, description, actor_user_id)
    VALUES (o.id, 'test_purchase', 'Compra de teste do Super Admin paga com saldo de teste (sem dinheiro real).', p_user);
  END IF;
  ref := 'wallet:' || entry;
  INSERT INTO public.payment_attempts (order_id, method, amount_cents, status, external_reference, environment)
  VALUES (o.id, 'wallet', o.total_cents, 'pending', ref, o.environment);
  RETURN private.pix_confirm_order(o.id, ref, o.total_cents, CASE WHEN src <> orig_env THEN 'saldo de teste' ELSE 'saldo da carteira' END);
END $function$;
;

-- >>> source: 0031_create_notion_sync_items.sql
CREATE TABLE public.notion_sync_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notion_page_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT,
  price_cents BIGINT,
  info TEXT NOT NULL DEFAULT '',
  available BOOLEAN NOT NULL DEFAULT true,
  moved_bm_stock_id UUID REFERENCES public.bm_stock(id) ON DELETE SET NULL,
  moved_at TIMESTAMPTZ,
  moved_by UUID,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notion_sync_items_available_idx ON public.notion_sync_items (available, moved_bm_stock_id);
GRANT ALL ON public.notion_sync_items TO service_role;
ALTER TABLE public.notion_sync_items ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.notion_sync_items IS 'Área de espera dos produtos vindos do Notion: ficam separados do catálogo até a equipe mover para os produtos (bm_stock). Acesso somente via service role (painel Admin).'
;

-- >>> source: 0032_notion_sync_items_sold_at.sql
ALTER TABLE public.notion_sync_items ADD COLUMN IF NOT EXISTS sold_at timestamptz;
COMMENT ON COLUMN public.notion_sync_items.sold_at IS 'Quando o item sumiu da base do Notion (= vendido).';
;

-- >>> source: 0033_notion_sync_items_missing_since.sql
ALTER TABLE public.notion_sync_items ADD COLUMN IF NOT EXISTS missing_since timestamptz;
COMMENT ON COLUMN public.notion_sync_items.missing_since IS 'Item não apareceu numa leitura completa do Notion; não é prova de venda.';
COMMENT ON COLUMN public.notion_sync_items.sold_at IS 'Venda confirmada no Notion (categoria VENDIDOS ou status Done).';
;

-- >>> source: 0034_auto_digital_stock_on_batch.sql
CREATE OR REPLACE FUNCTION public.ensure_product_digital_stock()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  -- Produto que recebe lote de unidades é sempre de entrega automática; evita pedidos pagos parados em "aguardando entrega".
  UPDATE public.products SET delivery_type='digital_stock' WHERE id=NEW.product_id AND delivery_type='manual';
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ensure_product_digital_stock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_batch_ensure_digital_stock ON public.inventory_batches;
CREATE TRIGGER trg_batch_ensure_digital_stock BEFORE INSERT ON public.inventory_batches FOR EACH ROW EXECUTE FUNCTION public.ensure_product_digital_stock();
DROP TRIGGER IF EXISTS trg_item_ensure_digital_stock ON public.inventory_items;
CREATE TRIGGER trg_item_ensure_digital_stock BEFORE INSERT ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.ensure_product_digital_stock();
;

-- >>> source: 0035_backfill_proxy_plan_supplier_slug.sql
-- Restaura o vínculo dos planos de Proxy de PRODUÇÃO com o fornecedor: o slug real já estava salvo em
-- options.supplier_info.supplier_slug, mas a coluna supplier_slug (usada pela entrega automática) estava nula.
-- Somente planos de produção (is_qa = false): planos QA nunca podem ter vínculo com o fornecedor,
-- e a coluna supplier_slug é única (QA e produção compartilham o mesmo slug em options).
UPDATE public.proxy_plans
SET supplier_slug = options->'supplier_info'->>'supplier_slug',
    updated_at = now()
WHERE is_qa = false
  AND supplier_slug IS NULL
  AND options->'supplier_info'->>'supplier_slug' IS NOT NULL
  AND options->'supplier_info'->>'supplier_slug' <> '';
;

-- >>> source: 0036_proxy_fulfillment_manual_delivered_state.sql
ALTER TABLE public.proxy_fulfillments DROP CONSTRAINT proxy_fulfillments_state_check;
ALTER TABLE public.proxy_fulfillments ADD CONSTRAINT proxy_fulfillments_state_check CHECK (state = ANY (ARRAY['awaiting_payment','payment_confirmed','purchase_authorized','purchase_in_flight','provisioned','purchase_failed','indeterminate','manual_review','compensation_pending','manual_delivered']));
;

-- >>> source: 0037_proxy_delivery_integrity.sql
-- Durable claim refuses any prior attempt, including a manually reset state.
CREATE OR REPLACE FUNCTION public.proxy_fulfillment_claim(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.proxy_fulfillments SET state='purchase_in_flight', in_flight_since=now(),
    attempt_count=attempt_count+1, updated_at=now()
    WHERE id=p_id AND state='purchase_authorized' AND attempt_count=0 AND supplier_order_uuid IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n=1 THEN
    INSERT INTO public.proxy_fulfillment_events(fulfillment_id,from_state,to_state,reason)
      VALUES(p_id,'purchase_authorized','purchase_in_flight','claim');
  END IF;
  RETURN n=1;
END $$;
REVOKE ALL ON FUNCTION public.proxy_fulfillment_claim(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_claim(uuid) TO service_role;

-- Link operation BEFORE validating or storing credentials; never overwrite an existing operation.
CREATE OR REPLACE FUNCTION public.proxy_delivery_remember(p_subscription uuid, p_supplier_uuid text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.proxy_fulfillments%ROWTYPE; n int;
BEGIN
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id=p_subscription FOR UPDATE;
  IF NOT FOUND OR f.state NOT IN ('purchase_in_flight','indeterminate','manual_review','provisioned')
    OR f.attempt_count < 1 OR coalesce(length(trim(p_supplier_uuid)),0) < 8
    OR (f.supplier_order_uuid IS NOT NULL AND f.supplier_order_uuid <> p_supplier_uuid)
    THEN RAISE EXCEPTION 'INVALID_OPERATION'; END IF;
  UPDATE public.proxy_fulfillments SET supplier_order_uuid=p_supplier_uuid,updated_at=now() WHERE id=f.id;
  UPDATE public.proxy_subscriptions SET external_id=p_supplier_uuid WHERE id=p_subscription
    AND (external_id IS NULL OR external_id=p_supplier_uuid);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'OPERATION_LINK_FAILED'; END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.proxy_delivery_remember(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_delivery_remember(uuid,text) TO service_role;

-- All encrypted rows, status changes and history commit together, or all roll back.
CREATE OR REPLACE FUNCTION public.proxy_delivery_commit(
  p_subscription uuid, p_supplier_uuid text, p_credentials jsonb, p_reason text,
  p_starts_at timestamptz DEFAULT NULL, p_expires_at timestamptz DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.proxy_fulfillments%ROWTYPE; s public.proxy_subscriptions%ROWTYPE;
  expected int; actual int; distinct_ids int; c jsonb;
BEGIN
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id=p_subscription FOR UPDATE;
  IF NOT FOUND OR f.state NOT IN ('purchase_in_flight','indeterminate','manual_review','provisioned')
    OR f.supplier_order_uuid IS DISTINCT FROM p_supplier_uuid OR f.attempt_count < 1
    OR coalesce(length(trim(p_supplier_uuid)),0) < 8
    THEN RAISE EXCEPTION 'INVALID_DELIVERY_STATE'; END IF;
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id=p_subscription FOR UPDATE;
  IF NOT FOUND OR s.owner_id IS DISTINCT FROM f.owner_id THEN RAISE EXCEPTION 'INVALID_OWNER'; END IF;
  expected := (s.plan_snapshot->'config'->>'quantity')::int;
  IF expected IS NULL OR expected<1 OR p_credentials IS NULL OR jsonb_typeof(p_credentials)<>'array'
    OR jsonb_array_length(p_credentials)<>expected THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
  SELECT count(DISTINCT value->>'supplier_proxy_id') INTO distinct_ids FROM jsonb_array_elements(p_credentials);
  IF distinct_ids<>expected THEN RAISE EXCEPTION 'DUPLICATE_PROXY'; END IF;
  FOR c IN SELECT value FROM jsonb_array_elements(p_credentials) LOOP
    IF coalesce(length(trim(c->>'supplier_proxy_id')),0)=0
      OR coalesce(length(c->>'ciphertext'),0)=0 OR coalesce(length(c->>'iv'),0)=0
      THEN RAISE EXCEPTION 'INVALID_CREDENTIAL'; END IF;
    INSERT INTO public.proxy_credentials(subscription_id,owner_id,supplier_proxy_id,ciphertext,iv,key_version)
      VALUES(s.id,s.owner_id,c->>'supplier_proxy_id',c->>'ciphertext',c->>'iv',1)
      ON CONFLICT(subscription_id,supplier_proxy_id) DO UPDATE SET
        owner_id=EXCLUDED.owner_id,ciphertext=EXCLUDED.ciphertext,iv=EXCLUDED.iv,key_version=1;
  END LOOP;
  SELECT count(*) INTO actual FROM public.proxy_credentials WHERE subscription_id=s.id AND owner_id=s.owner_id;
  IF actual<>expected THEN RAISE EXCEPTION 'STORED_QUANTITY_MISMATCH'; END IF;
  UPDATE public.proxy_subscriptions SET status='active',operational_quantity=expected,
    last_sync_at=now(),sync_error=NULL,cycle_start=coalesce(p_starts_at,cycle_start),
    cycle_end=coalesce(p_expires_at,cycle_end) WHERE id=s.id;
  UPDATE public.proxy_fulfillments SET state='provisioned',last_error=NULL,last_error_code=NULL,updated_at=now() WHERE id=f.id;
  IF f.state<>'provisioned' THEN
    INSERT INTO public.proxy_fulfillment_events(fulfillment_id,from_state,to_state,reason)
      VALUES(f.id,f.state,'provisioned',p_reason);
    INSERT INTO public.proxy_subscription_events(subscription_id,event_type,from_status,to_status,description)
      VALUES(s.id,'supplier_sync',s.status,'active',p_reason);
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.proxy_delivery_commit(uuid,text,jsonb,text,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_delivery_commit(uuid,text,jsonb,text,timestamptz,timestamptz) TO service_role;

-- Lifecycle-only sync for already committed deliveries: never changes credentials or fulfillment.
CREATE OR REPLACE FUNCTION public.proxy_lifecycle_sync(
  p_subscription uuid, p_supplier_uuid text, p_status text,
  p_starts_at timestamptz DEFAULT NULL, p_expires_at timestamptz DEFAULT NULL
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.proxy_fulfillments%ROWTYPE; s public.proxy_subscriptions%ROWTYPE; mapped text;
BEGIN
  SELECT * INTO f FROM public.proxy_fulfillments WHERE subscription_id=p_subscription FOR UPDATE;
  IF NOT FOUND OR f.state<>'provisioned' OR f.supplier_order_uuid IS DISTINCT FROM p_supplier_uuid
    OR p_supplier_uuid IS NULL THEN RAISE EXCEPTION 'INVALID_LIFECYCLE_STATE'; END IF;
  SELECT * INTO s FROM public.proxy_subscriptions WHERE id=p_subscription FOR UPDATE;
  IF NOT FOUND OR s.owner_id IS DISTINCT FROM f.owner_id OR s.external_id IS DISTINCT FROM p_supplier_uuid
    THEN RAISE EXCEPTION 'INVALID_OPERATION'; END IF;
  mapped := CASE p_status WHEN 'active' THEN 'active' WHEN 'pending_renewal' THEN 'renewal_window'
    WHEN 'expired' THEN 'expired' WHEN 'cancelled' THEN 'cancelled' END;
  IF mapped IS NULL THEN RAISE EXCEPTION 'UNKNOWN_LIFECYCLE_STATUS'; END IF;
  IF NOT isfinite(coalesce(p_starts_at,s.cycle_start)) OR NOT isfinite(coalesce(p_expires_at,s.cycle_end))
    OR coalesce(p_expires_at,s.cycle_end)<coalesce(p_starts_at,s.cycle_start)
    THEN RAISE EXCEPTION 'INVALID_VALIDITY'; END IF;
  UPDATE public.proxy_subscriptions SET status=mapped,last_sync_at=now(),sync_error=NULL,
    cycle_start=coalesce(p_starts_at,cycle_start),cycle_end=coalesce(p_expires_at,cycle_end) WHERE id=s.id;
  IF s.status IS DISTINCT FROM mapped THEN
    INSERT INTO public.proxy_subscription_events(subscription_id,event_type,from_status,to_status,description)
      VALUES(s.id,'supplier_sync',s.status,mapped,'Status e validade por consulta; acessos preservados.');
  END IF;
  RETURN mapped;
END $$;
REVOKE ALL ON FUNCTION public.proxy_lifecycle_sync(uuid,text,text,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_lifecycle_sync(uuid,text,text,timestamptz,timestamptz) TO service_role;
;

-- >>> source: 0038_product_reviews_questions_gallery.sql
CREATE TABLE public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','hidden')),
  moderation_note text,
  moderated_by uuid,
  moderated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, user_id)
);
GRANT SELECT ON public.product_reviews TO authenticated;
GRANT ALL ON public.product_reviews TO service_role;
REVOKE TRUNCATE ON public.product_reviews FROM anon, authenticated;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read own reviews" ON public.product_reviews FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE INDEX product_reviews_product_status_idx ON public.product_reviews (product_id, status);

CREATE TABLE public.product_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  question text NOT NULL CHECK (char_length(btrim(question)) BETWEEN 5 AND 500),
  answer text CHECK (answer IS NULL OR char_length(answer) <= 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','hidden')),
  answered_by uuid,
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.product_questions TO authenticated;
GRANT ALL ON public.product_questions TO service_role;
REVOKE TRUNCATE ON public.product_questions FROM anon, authenticated;
ALTER TABLE public.product_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read own questions" ON public.product_questions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE INDEX product_questions_product_status_idx ON public.product_questions (product_id, status);
CREATE INDEX product_questions_user_created_idx ON public.product_questions (user_id, created_at);

-- Pergunta publicada precisa de resposta; limite de 5 perguntas por cliente por dia.
CREATE OR REPLACE FUNCTION public.guard_product_question()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (SELECT count(*) FROM public.product_questions q WHERE q.user_id = NEW.user_id AND q.created_at > now() - interval '24 hours') >= 5 THEN
      RAISE EXCEPTION 'question_daily_limit' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := 'pending'; NEW.answer := NULL; NEW.answered_by := NULL; NEW.answered_at := NULL;
  END IF;
  IF NEW.status = 'published' AND coalesce(btrim(NEW.answer), '') = '' THEN
    RAISE EXCEPTION 'question_answer_required' USING ERRCODE = 'P0001';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER guard_product_question BEFORE INSERT OR UPDATE ON public.product_questions FOR EACH ROW EXECUTE FUNCTION public.guard_product_question();

-- Avaliação só de compra real: pedido do próprio cliente, produção, pago, entregue, sem marca de teste, contendo o produto.
CREATE OR REPLACE FUNCTION public.product_review_eligible(_user uuid, _product bigint, _order uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.orders o JOIN public.order_items i ON i.order_id = o.id
    WHERE o.id = _order AND o.user_id = _user AND i.product_id = _product
      AND o.environment = 'production' AND o.payment_status = 'confirmed'
      AND o.status IN ('delivered','completed')
      AND coalesce(o.benefit_snapshot->>'test_purchase','') <> 'true'
      AND coalesce(o.benefit_snapshot->>'paid_with','') <> 'sandbox_wallet'
  )
$$;
REVOKE ALL ON FUNCTION public.product_review_eligible(uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.product_review_eligible(uuid, bigint, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.guard_product_review()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT public.product_review_eligible(NEW.user_id, NEW.product_id, NEW.order_id) THEN
      RAISE EXCEPTION 'review_not_eligible' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := 'pending'; NEW.moderated_by := NULL; NEW.moderated_at := NULL;
  ELSIF NEW.user_id <> OLD.user_id OR NEW.product_id <> OLD.product_id OR NEW.order_id <> OLD.order_id THEN
    RAISE EXCEPTION 'review_identity_immutable' USING ERRCODE = 'P0001';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER guard_product_review BEFORE INSERT OR UPDATE ON public.product_reviews FOR EACH ROW EXECUTE FUNCTION public.guard_product_review();

-- Vitrine: inclui fotos (tabela de imagens em ordem; senão a galeria do produto), somente https.
CREATE OR REPLACE FUNCTION public.storefront_catalog()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'categories', coalesce((
      SELECT jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'description', c.description, 'icon_key', c.icon_key, 'sort_order', c.sort_order, 'aliases', to_jsonb(c.previous_slugs)) ORDER BY c.sort_order, c.name)
      FROM public.product_categories c WHERE c.active = true AND c.visible = true
    ), '[]'::jsonb),
    'products', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'category', coalesce(c.slug, p.category), 'platform', p.platform, 'name', p.name,
        'description', p.description, 'price_cents', p.price_cents, 'compare_at_cents', p.compare_at_cents,
        'stock', greatest(p.stock, 0), 'attributes', p.attributes, 'updated_at', p.updated_at, 'available', p.active,
        'gallery', coalesce(
          (SELECT jsonb_agg(im.url ORDER BY im.sort_order, im.created_at) FROM public.product_images im WHERE im.product_id = p.id AND im.url LIKE 'https://%'),
          (SELECT jsonb_agg(g) FROM unnest(p.gallery) g WHERE g LIKE 'https://%'),
          '[]'::jsonb)
      ) ORDER BY p.id)
      FROM public.products p
      LEFT JOIN public.product_categories c ON c.id = p.category_id
      WHERE p.visible = true AND p.archived_at IS NULL AND (c.id IS NULL OR (c.active = true AND c.visible = true))
    ), '[]'::jsonb)
  );
$function$;
;

-- >>> source: 0039_revoke_feedback_write_grants.sql
REVOKE INSERT, UPDATE, DELETE ON public.product_reviews FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.product_questions FROM anon, authenticated;
;

-- >>> source: 0040_finance_summary_service.sql
CREATE OR REPLACE FUNCTION public.finance_summary_service(p_since timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH paid AS (
    SELECT o.id, o.created_at, coalesce(o.total_cents, 0)::bigint AS total, coalesce(o.discount_cents, 0)::bigint AS discount
    FROM public.orders o
    LEFT JOIN public.profiles p ON p.user_id = o.user_id
    WHERE o.created_at >= p_since
      AND coalesce(o.environment, 'production') = 'production'
      AND o.payment_status = 'confirmed'
      AND o.status IS DISTINCT FROM 'cancelled'
      AND coalesce(o.benefit_snapshot ->> 'test_purchase', '') <> 'true'
      AND coalesce(o.benefit_snapshot ->> 'paid_with', '') <> 'sandbox_wallet'
      AND coalesce(p.is_qa_account, false) = false
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = o.user_id)
      AND NOT (
        lower(coalesce(p.username, '')) ~ '^(qa[._-]|qaobj)'
        OR position('teste' in lower(coalesce(p.username, ''))) > 0
        OR lower(coalesce(p.username, '')) IN ('gmh2811', 'atend.francocontingencia')
      )
  ), wallet AS (
    SELECT * FROM public.wallet_ledger WHERE environment = 'production'
  ), refund_by AS (
    SELECT w.reference_id::text AS order_id, sum(abs(coalesce(w.real_amount_cents, 0)))::bigint AS refund
    FROM wallet w JOIN paid p ON p.id::text = w.reference_id::text
    WHERE w.entry_type = 'refund' GROUP BY 1
  ), net AS (
    SELECT p.id, p.created_at, p.discount, greatest(0, p.total - coalesce(r.refund, 0)) AS net
    FROM paid p LEFT JOIN refund_by r ON r.order_id = p.id::text
  ), pts AS (
    SELECT points, created_at FROM public.loyalty_points_ledger WHERE coalesce(environment, 'production') = 'production'
  )
  SELECT jsonb_build_object(
    'revenueCents', (SELECT coalesce(sum(net), 0) FROM net),
    'refundCents', (SELECT coalesce(sum(refund), 0) FROM refund_by),
    'discountCents', (SELECT coalesce(sum(discount), 0) FROM net),
    'paidOrders', (SELECT count(*) FROM net),
    'walletRealCents', (SELECT coalesce(sum(real_amount_cents), 0) FROM wallet),
    'walletPromoCents', (SELECT coalesce(sum(promo_amount_cents), 0) FROM wallet),
    'pointsOutstanding', (SELECT coalesce(sum(points), 0) FROM pts),
    'pointsInPeriod', (SELECT coalesce(sum(points), 0) FROM pts WHERE created_at >= p_since AND points > 0),
    'couponRedemptions', (SELECT count(*) FROM public.coupon_redemptions cr WHERE cr.created_at >= p_since AND EXISTS (SELECT 1 FROM net n WHERE n.id::text = cr.order_id::text)),
    'series', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', d, 'cents', c) ORDER BY d), '[]'::jsonb)
               FROM (SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') d, sum(net) c FROM net GROUP BY 1) s)
  );
$$;
REVOKE ALL ON FUNCTION public.finance_summary_service(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_summary_service(timestamptz) TO service_role;
;

-- >>> source: 0041_finance_summary_exclude_test_products.sql
CREATE OR REPLACE FUNCTION public.finance_summary_service(p_since timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH paid AS (
    SELECT o.id, o.created_at, coalesce(o.total_cents, 0)::bigint AS total, coalesce(o.discount_cents, 0)::bigint AS discount
    FROM public.orders o
    LEFT JOIN public.profiles p ON p.user_id = o.user_id
    WHERE o.created_at >= p_since
      AND coalesce(o.environment, 'production') = 'production'
      AND o.payment_status = 'confirmed'
      AND o.status IS DISTINCT FROM 'cancelled'
      AND coalesce(o.benefit_snapshot ->> 'test_purchase', '') <> 'true'
      AND coalesce(o.benefit_snapshot ->> 'paid_with', '') <> 'sandbox_wallet'
      AND coalesce(p.is_qa_account, false) = false
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = o.user_id)
      AND NOT (
        lower(coalesce(p.username, '')) ~ '^(qa[._-]|qaobj)'
        OR position('teste' in lower(coalesce(p.username, ''))) > 0
        OR lower(coalesce(p.username, '')) IN ('gmh2811', 'atend.francocontingencia')
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.order_items i
        LEFT JOIN public.products pr ON pr.id = i.product_id
        WHERE i.order_id = o.id
          AND (coalesce(pr.is_sandbox, false) OR coalesce(i.product_name, '') ~* '\[teste\]|test|tst|sandbox')
      )
  ), wallet AS (
    SELECT * FROM public.wallet_ledger WHERE environment = 'production'
  ), refund_by AS (
    SELECT w.reference_id::text AS order_id, sum(abs(coalesce(w.real_amount_cents, 0)))::bigint AS refund
    FROM wallet w JOIN paid p ON p.id::text = w.reference_id::text
    WHERE w.entry_type = 'refund' GROUP BY 1
  ), net AS (
    SELECT p.id, p.created_at, p.discount, greatest(0, p.total - coalesce(r.refund, 0)) AS net
    FROM paid p LEFT JOIN refund_by r ON r.order_id = p.id::text
  ), pts AS (
    SELECT points, created_at FROM public.loyalty_points_ledger WHERE coalesce(environment, 'production') = 'production'
  )
  SELECT jsonb_build_object(
    'revenueCents', (SELECT coalesce(sum(net), 0) FROM net),
    'refundCents', (SELECT coalesce(sum(refund), 0) FROM refund_by),
    'discountCents', (SELECT coalesce(sum(discount), 0) FROM net),
    'paidOrders', (SELECT count(*) FROM net),
    'walletRealCents', (SELECT coalesce(sum(real_amount_cents), 0) FROM wallet),
    'walletPromoCents', (SELECT coalesce(sum(promo_amount_cents), 0) FROM wallet),
    'pointsOutstanding', (SELECT coalesce(sum(points), 0) FROM pts),
    'pointsInPeriod', (SELECT coalesce(sum(points), 0) FROM pts WHERE created_at >= p_since AND points > 0),
    'couponRedemptions', (SELECT count(*) FROM public.coupon_redemptions cr WHERE cr.created_at >= p_since AND EXISTS (SELECT 1 FROM net n WHERE n.id::text = cr.order_id::text)),
    'series', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', d, 'cents', c) ORDER BY d), '[]'::jsonb)
               FROM (SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') d, sum(net) c FROM net GROUP BY 1) s)
  );
$$;
REVOKE ALL ON FUNCTION public.finance_summary_service(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_summary_service(timestamptz) TO service_role;
;

-- >>> source: 0042_bm_age_delivery_order.sql
CREATE OR REPLACE FUNCTION public.inventory_unit_created_on(p jsonb) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE m text[]; mo int;
BEGIN
  m := regexp_match(lower(coalesce(p->>'value', p::text)), '(\d{1,2}) de ([a-zç]{3})[a-zç]*\.? de (\d{4})');
  IF m IS NULL THEN RETURN NULL; END IF;
  mo := array_position(ARRAY['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'], m[2]);
  IF mo IS NULL THEN RETURN NULL; END IF;
  RETURN make_date(m[3]::int, mo, m[1]::int);
EXCEPTION WHEN others THEN RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION public.inventory_unit_created_on(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_inventory_items_service(p_product_id integer, p_quantity integer, p_order_id uuid, p_minutes integer DEFAULT 20)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_ids uuid[]; v_count integer; v_expires timestamptz := now() + make_interval(mins => greatest(p_minutes, 1));
  v_supplier boolean;
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  -- Fornecedor recebe as BMs mais recentes; cliente final recebe as mais antigas (valem mais). Sem data: por último.
  SELECT EXISTS (SELECT 1 FROM public.orders o JOIN public.supplier_profiles s ON s.user_id = o.user_id AND s.active WHERE o.id = p_order_id) INTO v_supplier;
  SELECT array_agg(id) INTO v_ids FROM (
    SELECT i.id FROM public.inventory_items i
    JOIN public.inventory_batches b ON b.id = i.batch_id AND b.status = 'active'
    WHERE i.product_id = p_product_id AND i.status = 'available'
    ORDER BY (public.inventory_unit_created_on(i.secret_payload) IS NULL),
      CASE WHEN v_supplier THEN NULL ELSE public.inventory_unit_created_on(i.secret_payload) END ASC,
      CASE WHEN v_supplier THEN public.inventory_unit_created_on(i.secret_payload) END DESC,
      i.created_at
    FOR UPDATE OF i SKIP LOCKED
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
END; $function$;
;

-- >>> source: 0043_bm_created_on_numeric_date_formats.sql
-- Data de criação da BM: passa a aceitar também 03/06/2026 e 2026-06-03, além de "3 de jun de 2026".
-- Datas inválidas (32/02/2026, 2026-02-30, 2025-02-29, mês 13, ano fora de 1990-2100) continuam sem data.
CREATE OR REPLACE FUNCTION public.inventory_unit_created_on(p jsonb)
 RETURNS date
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $f$
DECLARE
  v text;
  m text[];
  mo int;
  d date;
  y int;
BEGIN
  v := lower(coalesce(p->>'value', p::text));
  IF v IS NULL OR btrim(v) = '' THEN
    RETURN NULL;
  END IF;

  -- 1) Formato original: "3 de jun de 2026" (mês abreviado em português).
  m := regexp_match(v, '(^|[^0-9])(\d{1,2}) de ([a-zç]{3})[a-zç]*\.? de (\d{4})([^0-9]|$)');
  IF m IS NOT NULL THEN
    mo := array_position(ARRAY['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'], m[3]);
    y := m[4]::int;
    IF mo IS NOT NULL AND y BETWEEN 1990 AND 2100 THEN
      BEGIN
        d := make_date(y, mo, m[2]::int);
        IF d IS NOT NULL THEN RETURN d; END IF;
      EXCEPTION WHEN others THEN NULL;
      END;
    END IF;
  END IF;

  -- 2) ISO: "2026-06-03".
  m := regexp_match(v, '(^|[^0-9])(\d{4})-(\d{1,2})-(\d{1,2})([^0-9]|$)');
  IF m IS NOT NULL THEN
    y := m[2]::int;
    IF y BETWEEN 1990 AND 2100 THEN
      BEGIN
        d := make_date(y, m[3]::int, m[4]::int);
        IF d IS NOT NULL THEN RETURN d; END IF;
      EXCEPTION WHEN others THEN NULL;
      END;
    END IF;
  END IF;

  -- 3) Brasileiro: "03/06/2026" (dia, mês, ano).
  m := regexp_match(v, '(^|[^0-9])(\d{1,2})/(\d{1,2})/(\d{4})([^0-9]|$)');
  IF m IS NOT NULL THEN
    y := m[4]::int;
    IF y BETWEEN 1990 AND 2100 THEN
      BEGIN
        d := make_date(y, m[3]::int, m[2]::int);
        IF d IS NOT NULL THEN RETURN d; END IF;
      EXCEPTION WHEN others THEN NULL;
      END;
    END IF;
  END IF;

  RETURN NULL;
END
$f$;
REVOKE ALL ON FUNCTION public.inventory_unit_created_on(jsonb) FROM PUBLIC, anon, authenticated;
;

-- >>> source: 0044_atomic_inventory_batch_import.sql
CREATE OR REPLACE FUNCTION public.import_inventory_batch_service(p_actor uuid,p_product integer,p_label text,p_environment text,p_source text,p_units jsonb,p_skipped integer DEFAULT 0,p_ip text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $fn$
DECLARE bid uuid; sb boolean; n integer; stamp timestamptz:=clock_timestamp();
BEGIN
IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=p_actor AND account_status='active') OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p_actor AND (r.role='super_admin' OR EXISTS(SELECT 1 FROM public.role_permissions rp WHERE rp.role=r.role AND rp.permission='inventory:write'))) THEN RAISE EXCEPTION 'Acesso restrito.'; END IF;
IF p_environment NOT IN ('production','sandbox') OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 120 OR p_source IS NULL OR length(btrim(p_source)) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Dados do lote inválidos'; END IF;
IF jsonb_typeof(p_units) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Unidades inválidas'; END IF;
n:=jsonb_array_length(p_units); IF n<1 OR n>2000 THEN RAISE EXCEPTION 'Quantidade de unidades inválida'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_units) u WHERE jsonb_typeof(u->'value') IS DISTINCT FROM 'string' OR length(btrim(u->>'value')) NOT BETWEEN 1 AND 8000 OR coalesce(u->>'fp','') !~ '^[a-f0-9]{64}$') THEN RAISE EXCEPTION 'Unidade inválida'; END IF;
SELECT is_sandbox INTO sb FROM public.products WHERE id=p_product FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
IF coalesce(sb,false) IS DISTINCT FROM (p_environment='sandbox') THEN RAISE EXCEPTION 'INVENTORY_ENVIRONMENT_MISMATCH'; END IF;
INSERT INTO public.inventory_batches(product_id,label,environment,status,source,created_by) VALUES(p_product,p_label,p_environment,'active',p_source,p_actor) RETURNING id INTO bid;
INSERT INTO public.inventory_items(batch_id,product_id,status,secret_payload,fingerprint,created_at) SELECT bid,p_product,'available',jsonb_build_object('value',u->>'value'),u->>'fp',stamp+ordinality*interval '1 millisecond' FROM jsonb_array_elements(p_units) WITH ORDINALITY AS x(u,ordinality);
INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,actor_user_id,reason) SELECT id,p_product,bid,NULL,'available',p_actor,'importação de lote' FROM public.inventory_items WHERE batch_id=bid;
INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,after_data,ip) VALUES(p_actor,'inventory.batch.import','inventory',bid::text,jsonb_build_object('label',p_label,'imported',n,'skipped',greatest(coalesce(p_skipped,0),0),'environment',p_environment),p_ip);
RETURN jsonb_build_object('id',bid,'imported',n);
END $fn$;
REVOKE ALL ON FUNCTION public.import_inventory_batch_service(uuid,integer,text,text,text,jsonb,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.import_inventory_batch_service(uuid,integer,text,text,text,jsonb,integer,text) TO service_role;
;

-- >>> source: 0045_add_gallery_277.sql
update public.products set gallery = array['https://francocontingencia.com/__l5e/assets-v1/6094fa50-de68-40c1-9372-d27a788e3fd9/bm-api250-verificada-2.png'::text, 'https://francocontingencia.com/__l5e/assets-v1/26bd7256-faf3-469f-82a7-a7ebb6b924cb/bm-api2k-limite.png'::text] where id = 277;
;

-- >>> source: 0046_rename_bms_notion_label.sql
update public.section_visibility set label = 'Catálogo BMs Notion', description = 'Menu, rodapé e prévia na Home — catálogo incorporado do Notion' where key = 'bms-notion';
;
