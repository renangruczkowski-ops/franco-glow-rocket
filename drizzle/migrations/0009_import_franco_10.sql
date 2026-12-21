
-- >>> source: 0047_temp_email_admin_secure_storage.sql
CREATE TABLE public.temp_email_mailboxes (
  owner_id uuid PRIMARY KEY,
  session_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ciphertext text,
  iv text,
  key_version integer NOT NULL DEFAULT 1 CHECK (key_version = 1),
  status text NOT NULL DEFAULT 'creating' CHECK (status IN ('creating','active','closing','cleanup_pending','indeterminate')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '1 hour'),
  purge_after timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  lease_id uuid,
  lease_until timestamptz,
  CHECK ((ciphertext IS NULL) = (iv IS NULL)),
  CHECK (expires_at > created_at AND purge_after >= expires_at),
  CHECK ((lease_id IS NULL) = (lease_until IS NULL)),
  CHECK (status <> 'active' OR ciphertext IS NOT NULL)
);
GRANT ALL ON public.temp_email_mailboxes TO service_role;
REVOKE ALL ON public.temp_email_mailboxes FROM PUBLIC, anon, authenticated;
ALTER TABLE public.temp_email_mailboxes ENABLE ROW LEVEL SECURITY;
CREATE INDEX temp_email_mailboxes_purge_idx ON public.temp_email_mailboxes(purge_after);
CREATE TABLE public.temp_email_mail_tm_gate (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  permits timestamptz[] NOT NULL DEFAULT '{}'::timestamptz[],
  blocked_until timestamptz NOT NULL DEFAULT '-infinity'::timestamptz,
  CHECK (cardinality(permits) <= 8)
);
GRANT ALL ON public.temp_email_mail_tm_gate TO service_role;
REVOKE ALL ON public.temp_email_mail_tm_gate FROM PUBLIC, anon, authenticated;
ALTER TABLE public.temp_email_mail_tm_gate ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.temp_email_mail_tm_take_permit()
RETURNS TABLE(allowed boolean, retry_after_ms integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE g public.temp_email_mail_tm_gate%ROWTYPE; t timestamptz; recent timestamptz[];
BEGIN
  SELECT * INTO STRICT g FROM public.temp_email_mail_tm_gate WHERE id FOR UPDATE;
  t := clock_timestamp();
  SELECT coalesce(array_agg(x ORDER BY x), '{}'::timestamptz[]) INTO recent FROM unnest(g.permits) x WHERE x > t - interval '1100 milliseconds';
  IF g.blocked_until > t THEN
    UPDATE public.temp_email_mail_tm_gate SET permits=recent WHERE id;
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM (g.blocked_until-t))*1000)::integer);
  ELSIF cardinality(recent) >= 8 THEN
    UPDATE public.temp_email_mail_tm_gate SET permits=recent WHERE id;
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM (recent[1]+interval '1100 milliseconds'-t))*1000)::integer);
  ELSE
    UPDATE public.temp_email_mail_tm_gate SET permits=array_append(recent,t) WHERE id;
    RETURN QUERY SELECT true, 0;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.temp_email_mail_tm_take_permit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mail_tm_take_permit() TO service_role;
CREATE FUNCTION public.temp_email_mail_tm_backoff(p_seconds integer)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE public.temp_email_mail_tm_gate SET blocked_until=greatest(blocked_until,clock_timestamp()+make_interval(secs=>greatest(1,least(coalesce(p_seconds,60),86400)))) WHERE id;
$$;
REVOKE ALL ON FUNCTION public.temp_email_mail_tm_backoff(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mail_tm_backoff(integer) TO service_role;
CREATE FUNCTION public.temp_email_mailbox_claim(p_owner uuid, p_lease uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b public.temp_email_mailboxes%ROWTYPE;
BEGIN
  IF p_owner IS NULL OR p_lease IS NULL THEN RETURN false; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role IN ('admin','super_admin')) THEN RETURN false; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=p_owner AND account_status='active') THEN RETURN false; END IF;
  INSERT INTO public.temp_email_mailboxes(owner_id) VALUES(p_owner) ON CONFLICT(owner_id) DO NOTHING;
  SELECT * INTO STRICT b FROM public.temp_email_mailboxes WHERE owner_id=p_owner FOR UPDATE;
  IF b.lease_id IS NOT NULL THEN
    IF b.lease_until <= clock_timestamp() THEN UPDATE public.temp_email_mailboxes SET status='indeterminate' WHERE owner_id=p_owner; END IF;
    RETURN false;
  END IF;
  IF b.status='indeterminate' THEN RETURN false; END IF;
  UPDATE public.temp_email_mailboxes SET lease_id=p_lease, lease_until=clock_timestamp()+interval '120 seconds' WHERE owner_id=p_owner;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.temp_email_mailbox_claim(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mailbox_claim(uuid,uuid) TO service_role;
CREATE FUNCTION public.temp_email_mailbox_release(p_owner uuid, p_lease uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE public.temp_email_mailboxes SET lease_id=NULL,lease_until=NULL WHERE owner_id=p_owner AND lease_id=p_lease AND status <> 'indeterminate';
$$;
REVOKE ALL ON FUNCTION public.temp_email_mailbox_release(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mailbox_release(uuid,uuid) TO service_role;
CREATE FUNCTION public.temp_email_mailbox_purge()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n bigint;
BEGIN
  DELETE FROM public.temp_email_mailboxes b WHERE (b.purge_after <= clock_timestamp() OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.user_id=b.owner_id)) AND (b.lease_until IS NULL OR b.lease_until <= clock_timestamp());
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.temp_email_mailbox_purge() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mailbox_purge() TO service_role;
;

-- >>> source: 0048_mail_tm_permit_latency_margin.sql
-- PROPOSTA NAO APLICADA. Altera apenas a janela da funcao exclusiva Mail.tm.
-- 8 reservas por 5s + despacho em ate 4s => no maximo 8 despachos por 1s.
-- Nao amplia o limite de 8/s, nao cria tabelas, jobs ou chamadas externas.
CREATE OR REPLACE FUNCTION public.temp_email_mail_tm_take_permit()
RETURNS TABLE(allowed boolean, retry_after_ms integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE g public.temp_email_mail_tm_gate%ROWTYPE; t timestamptz; recent timestamptz[];
BEGIN
  SELECT * INTO STRICT g FROM public.temp_email_mail_tm_gate WHERE id FOR UPDATE;
  t := clock_timestamp();
  SELECT coalesce(array_agg(x ORDER BY x), '{}'::timestamptz[]) INTO recent FROM unnest(g.permits) x WHERE x > t - interval '5000 milliseconds';
  IF g.blocked_until > t THEN
    UPDATE public.temp_email_mail_tm_gate SET permits=recent WHERE id;
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM (g.blocked_until-t))*1000)::integer);
  ELSIF cardinality(recent) >= 8 THEN
    UPDATE public.temp_email_mail_tm_gate SET permits=recent WHERE id;
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM (recent[1]+interval '5000 milliseconds'-t))*1000)::integer);
  ELSE
    UPDATE public.temp_email_mail_tm_gate SET permits=array_append(recent,t) WHERE id;
    RETURN QUERY SELECT true, 0;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.temp_email_mail_tm_take_permit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mail_tm_take_permit() TO service_role;
;

-- >>> source: 0049_clonezin_purchases.sql
CREATE TABLE public.clonezin_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id text NOT NULL UNIQUE,
  product_id integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  units jsonb NOT NULL,
  status text NOT NULL DEFAULT 'bought' CHECK (status IN ('bought','imported')),
  actor uuid,
  last_error text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  imported_at timestamptz
);
GRANT ALL ON public.clonezin_purchases TO service_role;
REVOKE ALL ON public.clonezin_purchases FROM anon, authenticated;
ALTER TABLE public.clonezin_purchases ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.clonezin_purchases IS 'Service-role only: supplier purchases saved before stock import so a failed import is retried without buying again.';
;

-- >>> source: 0050_private_bm_delivery.sql
CREATE TABLE public.bm_stock_delivery (
  bm_stock_id uuid PRIMARY KEY REFERENCES public.bm_stock(id) ON DELETE CASCADE,
  bm_external_id text NOT NULL,
  bm_name text NOT NULL,
  admin_invite_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.bm_stock_delivery TO service_role;
REVOKE ALL ON public.bm_stock_delivery FROM anon, authenticated;
ALTER TABLE public.bm_stock_delivery ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.bm_stock_delivery IS 'Private BM delivery data (invite links). Service role only; never exposed to clients.';
;

-- >>> source: 0051_retire_unsigned_sandbox_expiry_arm.sql
CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_arm()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  -- Expiration now runs in the existing managed authenticated asaas-expire callback.
  -- Never create an unsigned callback or a second polling job.
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.asaas_sbx_expiry_arm() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_sbx_expiry_arm() TO service_role;
COMMENT ON FUNCTION public.asaas_sbx_expiry_arm() IS 'Deprecated unsigned scheduler: sandbox expiry shares the existing managed authenticated minute callback; no order mutation.';
;

-- >>> source: 0052_supplier_purchase_after_payment.sql
ALTER TABLE public.clonezin_purchases ADD COLUMN IF NOT EXISTS order_id uuid;
ALTER TABLE public.clonezin_purchases ALTER COLUMN units DROP NOT NULL;
ALTER TABLE public.clonezin_purchases DROP CONSTRAINT clonezin_purchases_status_check;
ALTER TABLE public.clonezin_purchases ADD CONSTRAINT clonezin_purchases_status_check CHECK (status = ANY (ARRAY['claimed','bought','imported','review']));
CREATE UNIQUE INDEX IF NOT EXISTS clonezin_purchases_order_product_key ON public.clonezin_purchases (order_id, product_id) WHERE order_id IS NOT NULL;
;

-- >>> source: 0053_home_hero_banners_image_url.sql
alter table public.home_hero_banners add column if not exists image_url text;

update public.home_hero_banners set image_url = '/__l5e/assets-v1/048b4b80-da04-466e-af40-57b3111e2205/banner_01_meta_ads_quadrado.png' where id = '494fb1d3-5606-4c07-8bb8-3cebf6818e7b';
update public.home_hero_banners set image_url = '/__l5e/assets-v1/23bf9398-b257-4b94-9537-f687d0237672/banner_03_google_tiktok_quadrado.png' where id = 'c42f54c5-b275-409b-b7a0-393c2e03ba7f';
update public.home_hero_banners set eyebrow = 'Área do Cliente', title = 'Compre e receba em poucos minutos', body = 'Processo seguro, entrega automática e suporte em horário comercial.', cta_label = 'Conferir ativos', category_slug = '', image_url = '/__l5e/assets-v1/a440df98-fee7-43e1-bf79-43b1a3876609/banner_04_area_cliente_quadrado.png' where id = '97b007a8-caf1-45dd-b58a-8b6a4ac63190';
update public.home_hero_banners set image_url = '/__l5e/assets-v1/e1469365-689e-40b6-8bca-715d15b9cad4/banner_02_proxies_quadrado.png' where id = '9fedeebf-f698-4f5f-b0de-056d1bd7ed01';
;

-- >>> source: 0054_asaas_auto_completion_after_delivery.sql
CREATE OR REPLACE FUNCTION public.complete_automatic_digital_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.created_at < '2026-10-09T18:20:17Z'::timestamptz OR NEW.payment_status IS DISTINCT FROM 'confirmed' OR NEW.status NOT IN ('paid','processing','awaiting_delivery','delivered') THEN RETURN NEW; END IF;
 -- Asaas: conclui só com tentativa Asaas confirmada e sem revisão de pagamento pendente; a entrega completa abaixo continua obrigatória.
 IF EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=NEW.id AND external_reference LIKE 'asaas%') AND (
   NOT EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=NEW.id AND external_reference LIKE 'asaas%' AND status='confirmed' AND environment=NEW.environment)
   OR EXISTS(SELECT 1 FROM public.order_events WHERE order_id=NEW.id AND event_type='asaas_payment_review')) THEN RETURN NEW; END IF;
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

CREATE OR REPLACE FUNCTION public.refresh_automatic_digital_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 -- A regra de quem pode concluir (inclusive Asaas) fica toda em complete_automatic_digital_order.
 UPDATE public.orders o SET status=o.status FROM public.order_items oi WHERE oi.id=NEW.order_item_id AND o.id=oi.order_id AND o.created_at >= '2026-10-09T18:20:17Z'::timestamptz AND o.payment_status='confirmed' AND o.status IN ('paid','processing','awaiting_delivery');
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.notify_order_delivered() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 -- Avisa uma única vez por pedido, ao entregar ou ao concluir automaticamente.
 IF NEW.status IN ('delivered','completed') AND OLD.status IS DISTINCT FROM NEW.status AND OLD.status NOT IN ('delivered','completed') AND NEW.user_id IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=NEW.user_id AND kind='order_delivered' AND link='/dashboard/ativos?pedido=' || NEW.id) THEN
   INSERT INTO public.notifications (user_id, title, body, kind, link)
   VALUES (NEW.user_id, 'Seu produto chegou!', 'Pedido #' || coalesce(NEW.order_number::text, left(NEW.id::text, 8)) || ' foi pago e entregue. Clique para ver seus produtos.', 'order_delivered', '/dashboard/ativos?pedido=' || NEW.id);
 END IF;
 RETURN NEW;
END $$;
;

-- >>> source: 0055_wallet_topup_auto_credit.sql
CREATE TABLE public.wallet_topup_unlocks (
  user_id uuid PRIMARY KEY,
  unlocked_by uuid NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.wallet_topup_unlocks FROM anon, authenticated;
GRANT ALL ON public.wallet_topup_unlocks TO service_role;
ALTER TABLE public.wallet_topup_unlocks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.wallet_topup_eligible(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
  SELECT EXISTS (SELECT 1 FROM public.wallet_topups WHERE user_id = _user AND status = 'confirmed')
      OR EXISTS (SELECT 1 FROM public.wallet_topup_unlocks WHERE user_id = _user)
$$;

CREATE OR REPLACE FUNCTION public.wallet_topup_eligible_service(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
  SELECT private.wallet_topup_eligible(_user)
$$;
REVOKE ALL ON FUNCTION public.wallet_topup_eligible_service(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_topup_eligible_service(uuid) TO service_role;

-- Credita uma recarga já confirmada pelo banco (idempotente; mesma chave da aprovação manual).
CREATE OR REPLACE FUNCTION private.credit_provider_topup(_topup_id uuid, _note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _t public.wallet_topups%ROWTYPE; _last public.wallet_ledger%ROWTYPE; _status text;
BEGIN
  SELECT * INTO _t FROM public.wallet_topups WHERE id = _topup_id FOR UPDATE;
  IF _t.id IS NULL THEN RETURN 'not_found'; END IF;
  IF _t.status = 'confirmed' THEN RETURN 'already'; END IF;
  IF _t.status <> 'awaiting_review' OR coalesce(_t.received_cents,0) < _t.amount_cents THEN RETURN 'not_ready'; END IF;
  SELECT account_status INTO _status FROM public.profiles WHERE user_id = _t.user_id;
  IF _status = 'blocked' THEN RETURN 'held_blocked'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_t.user_id::text || ':' || _t.environment, 0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id = _t.user_id AND environment = _t.environment ORDER BY created_at DESC, id DESC LIMIT 1;
  PERFORM set_config('franco.ledger_origin', 'provider_confirmed_topup', true);
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents,
    real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment, actor_admin_id, adjustment_reason)
  VALUES (_t.user_id, 'asaas-topup:' || _t.id, 'topup', _t.amount_cents, 0,
    coalesce(_last.real_balance_after_cents,0) + _t.amount_cents, coalesce(_last.promo_balance_after_cents,0),
    'Recarga PIX', 'wallet_topup', _t.id, jsonb_build_object('auto_credit', true, 'provider', _t.provider), _t.environment, NULL, _note)
  ON CONFLICT (idempotency_key) DO NOTHING;
  PERFORM set_config('franco.ledger_origin', '', true);
  UPDATE public.wallet_topups SET status = 'confirmed', confirmed_at = now(), reviewed_at = now(),
    review_note = coalesce(_note, review_note) WHERE id = _t.id;
  RETURN 'credited';
END $$;

CREATE OR REPLACE FUNCTION private.confirm_wallet_topup(_topup_id uuid, _received_cents bigint, _provider_status text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _t public.wallet_topups%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.wallet_topups WHERE id = _topup_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF _t.status = 'confirmed' THEN RETURN true; END IF;
  IF _t.status = 'pending' THEN
    IF _received_cents < _t.amount_cents THEN
      UPDATE public.wallet_topups SET failure_reason = 'Valor recebido menor que o valor da recarga.' WHERE id = _t.id;
      RETURN false;
    END IF;
    UPDATE public.wallet_topups SET status = 'awaiting_review', provider_confirmed_at = now(), received_cents = _received_cents, failure_reason = NULL WHERE id = _t.id;
  ELSIF _t.status <> 'awaiting_review' THEN
    RETURN false;
  END IF;
  PERFORM private.credit_provider_topup(_t.id, 'Crédito automático: pagamento confirmado pelo banco (' || coalesce(_provider_status,'') || ')');
  RETURN true;
END $$;

-- Liberação imediata autorizada pela proprietária: recarga do Henrique (R$ 780,00, confirmada no Asaas).
-- (one-off credit release for a record of the original project removed during import)
;

-- >>> source: 0056_finance_summary_exclude_courtesy.sql
CREATE OR REPLACE FUNCTION public.finance_summary_service(p_since timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
      AND coalesce(o.benefit_snapshot ->> 'courtesy', '') <> 'true'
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
$function$;
;

-- >>> source: 0057_invite_link_age_alert.sql
ALTER TABLE public.inventory_batches ADD COLUMN IF NOT EXISTS link_generated_on date;

CREATE TABLE IF NOT EXISTS public.ops_alert_state (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.ops_alert_state FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ops_alert_state TO service_role;
ALTER TABLE public.ops_alert_state ENABLE ROW LEVEL SECURITY;
;

-- >>> source: 0058_sheet_stock_rows.sql
CREATE TABLE IF NOT EXISTS public.sheet_stock_rows (
  inventory_item_id uuid PRIMARY KEY REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  spreadsheet_id text NOT NULL,
  sheet_title text NOT NULL,
  row_number integer NOT NULL CHECK (row_number > 1),
  status_column text NOT NULL DEFAULT 'F',
  marked_sold_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (spreadsheet_id, sheet_title, row_number)
);
REVOKE ALL ON public.sheet_stock_rows FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sheet_stock_rows TO service_role;
ALTER TABLE public.sheet_stock_rows ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS sheet_stock_rows_pending_idx ON public.sheet_stock_rows (inventory_item_id) WHERE marked_sold_at IS NULL;
;

-- >>> source: 0059_sheet_stock_rows_sheet_id.sql
ALTER TABLE public.sheet_stock_rows ADD COLUMN IF NOT EXISTS sheet_id integer NOT NULL DEFAULT 0;
UPDATE public.sheet_stock_rows SET sheet_title = '#216 - BM Verificada Drop Ads Premium', sheet_id = 0 WHERE spreadsheet_id = '1FJcm1aUplBjX-ruGWbSiFzO1GMdvhtYdKbD1eITk99U';
;
