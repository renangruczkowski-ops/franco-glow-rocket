
-- >>> source: 0015_asaas_original_units_recovery.sql
CREATE OR REPLACE FUNCTION public.asaas_hold_payment_review_service(p_order_id uuid,p_reference text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF o.id IS NULL OR o.created_at < '2026-10-09T18:30:00Z'::timestamptz OR o.environment <> 'production' THEN RETURN 'skipped'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=o.id AND external_reference=p_reference AND external_reference LIKE 'asaas-prd:%' AND environment=o.environment) THEN RETURN 'skipped'; END IF;
 UPDATE public.payment_attempts SET failure_reason='Asaas: pagamento sem prova temporal suficiente; revisão manual com reservas preservadas.' WHERE order_id=o.id AND external_reference=p_reference;
 UPDATE public.inventory_reservations SET expires_at='infinity'::timestamptz WHERE order_id=o.id AND status='active';
 IF NOT EXISTS(SELECT 1 FROM public.order_events WHERE order_id=o.id AND event_type='asaas_payment_review') THEN
 INSERT INTO public.order_events(order_id,event_type,description) VALUES(o.id,'asaas_payment_review','Pagamento Asaas exige revisão; nenhuma entrega nem liberação de unidades.');
 END IF;
 RETURN 'manual_review';
END $$;
REVOKE ALL ON FUNCTION public.asaas_hold_payment_review_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_hold_payment_review_service(uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.asaas_retry_digital_delivery_service(p_order_id uuid,p_reference text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o public.orders%ROWTYPE; i record;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF o.id IS NULL OR o.created_at < '2026-10-09T18:30:00Z'::timestamptz OR o.environment <> 'production' THEN RETURN 'historical_skipped'; END IF;
 IF o.payment_status IS DISTINCT FROM 'confirmed' OR o.status NOT IN ('paid','processing','awaiting_delivery','delivered') THEN RETURN 'skipped'; END IF;
 IF p_reference NOT LIKE 'asaas-prd:%' OR NOT EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=o.id AND external_reference=p_reference AND status='confirmed' AND environment=o.environment AND failure_reason IS NULL) THEN RETURN 'skipped'; END IF;
 UPDATE public.inventory_reservations SET expires_at='infinity'::timestamptz WHERE order_id=o.id AND status='active';
 FOR i IN SELECT oi.id FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.delivery_type='digital_stock' LOOP
 PERFORM public.deliver_inventory_item_service(i.id,o.environment);
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.delivery_type IS DISTINCT FROM 'digital_stock') THEN RETURN 'manual_preserved'; END IF;
 IF EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id WHERE oi.order_id=o.id AND (d.id IS NULL OR d.status IS DISTINCT FROM 'delivered' OR d.environment IS DISTINCT FROM o.environment OR NOT public.digital_delivery_complete(d.secure_payload,oi.quantity) OR NOT EXISTS(SELECT 1 FROM public.inventory_items u WHERE u.id=d.inventory_item_id AND u.sold_order_item_id=oi.id AND u.status='sold') OR (SELECT count(*) FROM public.inventory_items u JOIN public.inventory_batches b ON b.id=u.batch_id WHERE u.sold_order_item_id=oi.id AND u.status='sold' AND u.product_id=oi.product_id AND b.product_id=oi.product_id AND b.environment=o.environment) <> oi.quantity)) THEN
 UPDATE public.orders SET status='awaiting_delivery' WHERE id=o.id;
 RETURN 'awaiting_delivery'; END IF;
 UPDATE public.orders SET status='completed' WHERE id=o.id;
 INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(o.id,'completed',o.status,'completed','Asaas: conteúdo digital completo, unidades originais; conclusão automática.');
 RETURN 'completed';
END $$;
REVOKE ALL ON FUNCTION public.asaas_retry_digital_delivery_service(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_retry_digital_delivery_service(uuid,text) TO service_role;
;

-- >>> source: 0016_asaas_authenticated_bounded_reconciliation.sql
-- lovable-cron-fallback-reviewed: Existing 3-minute PIX deadline needs minute-level recovery when webhook/API fails; wake on enqueue, sleep after drain, no permanent polling. Maximum 1440/day only with outstanding work; private token and disabled config prevent activation now.
CREATE TABLE public.asaas_scheduler_config (
 id boolean PRIMARY KEY DEFAULT true CHECK (id),
 endpoint text NOT NULL,
 bearer_token text NOT NULL,
 enabled boolean NOT NULL DEFAULT false
);
GRANT SELECT, INSERT, UPDATE ON public.asaas_scheduler_config TO service_role;
ALTER TABLE public.asaas_scheduler_config ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.asaas_prd_recovery_candidates(p_limit integer DEFAULT 10)
RETURNS SETOF public.payment_attempts LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT a.* FROM public.payment_attempts a JOIN public.orders o ON o.id=a.order_id
 WHERE a.environment='production' AND o.environment='production' AND o.created_at >= '2026-10-09T18:30:00Z'::timestamptz
 AND a.external_reference LIKE 'asaas-prd%' AND a.method='pix'
 AND (a.failure_reason IS NULL OR a.failure_reason LIKE 'Criação indeterminada%')
 AND ((a.status='pending' AND o.status='awaiting_payment') OR
 (a.status='confirmed' AND o.status IN ('paid','processing','awaiting_delivery','delivered') AND EXISTS (
 SELECT 1 FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id
 LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id
 WHERE oi.order_id=o.id AND p.delivery_type='digital_stock'
 AND (d.id IS NULL OR d.status IS DISTINCT FROM 'delivered' OR d.environment IS DISTINCT FROM o.environment OR NOT public.digital_delivery_complete(d.secure_payload,oi.quantity)))))
 ORDER BY a.created_at,a.id LIMIT greatest(1,least(p_limit,100));
$$;
REVOKE ALL ON FUNCTION public.asaas_prd_recovery_candidates(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_prd_recovery_candidates(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.asaas_prd_dispatch()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.asaas_scheduler_config%ROWTYPE;
BEGIN
 SELECT * INTO c FROM public.asaas_scheduler_config WHERE id AND enabled;
 IF c.id IS NULL THEN RETURN NULL; END IF;
 RETURN net.http_post(url:=c.endpoint, headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||c.bearer_token),body:='{}'::jsonb,timeout_milliseconds:=120000);
END; $$;
REVOKE ALL ON FUNCTION public.asaas_prd_dispatch() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_prd_dispatch() TO service_role;

CREATE OR REPLACE FUNCTION public.asaas_prd_expiry_arm()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  -- Import note: this app's minute callback is a managed schedule; SQL no longer arms or removes cron jobs.
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.asaas_prd_expiry_disarm_if_drained()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('asaas-prd-expire',0));
 IF EXISTS(SELECT 1 FROM public.asaas_prd_recovery_candidates(1)) THEN RETURN false; END IF;
 RETURN true;
END; $$;
DROP TRIGGER IF EXISTS trg_asaas_prd_expiry_arm ON public.payment_attempts;
CREATE TRIGGER trg_asaas_prd_expiry_arm AFTER INSERT OR UPDATE OF external_reference,status,failure_reason ON public.payment_attempts FOR EACH ROW EXECUTE FUNCTION public.asaas_prd_expiry_arm();
;

-- >>> source: 0017_asaas_reconcile_registered_content_completion.sql
CREATE OR REPLACE FUNCTION public.asaas_prd_recovery_candidates(p_limit integer DEFAULT 10)
RETURNS SETOF public.payment_attempts LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT a.* FROM public.payment_attempts a JOIN public.orders o ON o.id=a.order_id
 WHERE a.environment='production' AND o.environment='production' AND o.created_at >= '2026-10-09T18:30:00Z'::timestamptz
 AND a.external_reference LIKE 'asaas-prd%' AND a.method='pix'
 AND (a.failure_reason IS NULL OR a.failure_reason LIKE 'Criação indeterminada%')
 AND ((a.status='pending' AND o.status='awaiting_payment') OR
 (a.status='confirmed' AND o.status IN ('paid','processing','awaiting_delivery','delivered') AND
 EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id) AND (
 NOT EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.delivery_type IS DISTINCT FROM 'digital_stock') OR EXISTS (
 SELECT 1 FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id
 LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id
 WHERE oi.order_id=o.id AND p.delivery_type='digital_stock'
 AND (d.id IS NULL OR d.status IS DISTINCT FROM 'delivered' OR d.environment IS DISTINCT FROM o.environment OR NOT public.digital_delivery_complete(d.secure_payload,oi.quantity))))))
 ORDER BY a.created_at,a.id LIMIT greatest(1,least(p_limit,100));
$$;
;

-- >>> source: 0018_protect_asaas_controlled_test_scope.sql
CREATE OR REPLACE FUNCTION public.guard_asaas_controlled_test_setting()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE r text;
BEGIN
 IF (TG_OP <> 'INSERT' AND OLD.key='payments.asaas_controlled_test') OR (TG_OP <> 'DELETE' AND NEW.key='payments.asaas_controlled_test') THEN
 r:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role',nullif(current_setting('request.jwt.claim.role',true),''));
 IF r IS DISTINCT FROM 'service_role' AND current_user NOT IN ('postgres','supabase_admin') THEN RAISE EXCEPTION 'Controlled test scope is restricted to privileged configuration.' USING ERRCODE='42501'; END IF;
 IF TG_OP <> 'DELETE' AND NEW.is_public THEN RAISE EXCEPTION 'Controlled test scope must remain private.' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_asaas_controlled_test_setting() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_asaas_controlled_test_setting() TO service_role;
CREATE TRIGGER protect_asaas_controlled_test_setting BEFORE INSERT OR UPDATE OR DELETE ON public.site_settings FOR EACH ROW EXECUTE FUNCTION public.guard_asaas_controlled_test_setting();
;

-- >>> source: 0019_asaas_admin_preparation.sql
CREATE TABLE public.asaas_controlled_preparations (
 order_id uuid PRIMARY KEY REFERENCES public.orders(id), buyer_id uuid NOT NULL, actor_id uuid NOT NULL, product_id bigint NOT NULL, quantity integer NOT NULL, amount_cents bigint NOT NULL, authorization_note text NOT NULL, authorized_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'prepared', cancelled_at timestamptz, idempotency_key uuid NOT NULL UNIQUE
);
GRANT ALL ON public.asaas_controlled_preparations TO service_role;
ALTER TABLE public.asaas_controlled_preparations ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.asaas_controlled_preparations IS 'Private preparation is not payment authorization; no browser grants or policies.';
CREATE OR REPLACE FUNCTION public.asaas_prepare_controlled_service(p_actor uuid,p_buyer uuid,p_product bigint,p_quantity integer,p_amount bigint,p_authorization text,p_key uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE prod public.products%ROWTYPE; existing public.asaas_controlled_preparations%ROWTYPE; oid uuid; ids uuid[]; stamp timestamptz:=now();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('asaas-controlled-preparation',0));
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role IN ('admin','super_admin')) OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=p_actor AND account_status='active') THEN RAISE EXCEPTION 'Acesso restrito a Admin ativo'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_buyer AND role IN ('admin','super_admin')) OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=p_buyer AND account_status='active') THEN RAISE EXCEPTION 'Comprador precisa ser Admin ativo'; END IF;
 SELECT * INTO existing FROM public.asaas_controlled_preparations WHERE idempotency_key=p_key;
 IF FOUND THEN
  IF existing.actor_id<>p_actor OR existing.buyer_id<>p_buyer OR existing.product_id<>p_product OR existing.quantity<>p_quantity OR existing.amount_cents<>p_amount OR existing.authorization_note<>trim(p_authorization) THEN RAISE EXCEPTION 'Preparação divergente'; END IF;
  IF existing.status='cancelled' THEN RAISE EXCEPTION 'Preparação já cancelada'; END IF;
  RETURN existing.order_id;
 END IF;
 IF EXISTS(SELECT 1 FROM public.asaas_controlled_preparations WHERE status<>'cancelled') OR EXISTS(SELECT 1 FROM public.site_settings WHERE key='payments.asaas_controlled_test' AND value<>'null'::jsonb) THEN RAISE EXCEPTION 'Já existe um escopo controlado; não será substituído'; END IF;
 IF p_quantity IS NULL OR p_quantity<1 OR p_quantity>100 OR p_amount IS NULL OR p_amount<=0 OR length(trim(coalesce(p_authorization,'')))<5 THEN RAISE EXCEPTION 'Dados de autorização inválidos'; END IF;
 SELECT * INTO prod FROM public.products WHERE id=p_product FOR UPDATE;
 IF NOT FOUND OR NOT prod.active OR NOT prod.visible OR prod.archived_at IS NOT NULL OR prod.is_sandbox OR prod.delivery_type<>'digital_stock' OR prod.price_cents<=0 THEN RAISE EXCEPTION 'Produto digital de produção indisponível'; END IF;
 IF prod.price_cents*p_quantity<>p_amount THEN RAISE EXCEPTION 'Valor informado diverge do preço atual do produto'; END IF;
 SELECT array_agg(id) INTO ids FROM (SELECT i.id FROM public.inventory_items i JOIN public.inventory_batches b ON b.id=i.batch_id WHERE i.product_id=p_product AND b.product_id=p_product AND b.environment='production' AND i.status='available' ORDER BY i.created_at,i.id FOR UPDATE OF i SKIP LOCKED LIMIT p_quantity) x;
 IF coalesce(array_length(ids,1),0)<>p_quantity THEN RAISE EXCEPTION 'Estoque de produção insuficiente'; END IF;
 INSERT INTO public.orders(user_id,status,payment_status,subtotal_cents,total_cents,payment_method,environment,idempotency_key,benefit_snapshot,created_at) VALUES(p_buyer,'awaiting_payment','pending',p_amount,p_amount,'pix','production','asaas-prepare:'||p_key,jsonb_build_object('provider','asaas'),stamp) RETURNING id INTO oid;
 INSERT INTO public.order_items(order_id,product_id,product_name,quantity,unit_price_cents,total_cents) VALUES(oid,p_product,prod.name,p_quantity,prod.price_cents,p_amount);
 INSERT INTO public.asaas_controlled_preparations(order_id,buyer_id,actor_id,product_id,quantity,amount_cents,authorization_note,authorized_at,idempotency_key) VALUES(oid,p_buyer,p_actor,p_product,p_quantity,p_amount,trim(p_authorization),stamp,p_key);
 UPDATE public.inventory_items SET status='reserved',reserved_until='infinity'::timestamptz WHERE id=ANY(ids);
 INSERT INTO public.inventory_reservations(inventory_item_id,order_id,status,expires_at) SELECT unnest(ids),oid,'active','infinity'::timestamptz ON CONFLICT(inventory_item_id) DO UPDATE SET order_id=excluded.order_id,status='active',expires_at=excluded.expires_at;
 INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,order_id,reason) SELECT i.id,i.product_id,i.batch_id,'available','reserved',oid,'preparação controlada Asaas sem cobrança' FROM public.inventory_items i WHERE id=ANY(ids);
 INSERT INTO public.site_settings(key,value,group_name,is_public,label,updated_by) VALUES('payments.asaas_controlled_test',jsonb_build_object('orderId',oid,'userId',p_buyer,'amountCents',p_amount,'authorizedAt',to_char(stamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'items',jsonb_build_array(jsonb_build_object('productId',p_product,'quantity',p_quantity))),'pagamentos',false,'Pedido controlado Asaas',p_actor) ON CONFLICT(key) DO UPDATE SET value=excluded.value,is_public=false,updated_by=p_actor,updated_at=stamp;
 INSERT INTO public.order_events(order_id,event_type,description,actor_user_id) VALUES(oid,'asaas_prepared','Preparação autorizada; unidades reservadas, nenhuma cobrança gerada.',p_actor);
 INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data) VALUES(p_actor,'asaas.controlled.prepare','orders',oid::text,trim(p_authorization),jsonb_build_object('buyer',p_buyer,'product',p_product,'quantity',p_quantity,'amount_cents',p_amount,'status','prepared'));
 RETURN oid;
END $$;
REVOKE ALL ON FUNCTION public.asaas_prepare_controlled_service(uuid,uuid,bigint,integer,bigint,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_prepare_controlled_service(uuid,uuid,bigint,integer,bigint,text,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.asaas_cancel_preparation_service(p_actor uuid,p_order uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE prep public.asaas_controlled_preparations%ROWTYPE; ord public.orders%ROWTYPE; ids uuid[];
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('asaas-controlled-preparation',0));
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role IN ('admin','super_admin')) OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=p_actor AND account_status='active') THEN RAISE EXCEPTION 'Acesso restrito a Admin ativo'; END IF;
 SELECT * INTO prep FROM public.asaas_controlled_preparations WHERE order_id=p_order FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Preparação não encontrada'; END IF;
 SELECT * INTO ord FROM public.orders WHERE id=p_order FOR UPDATE;
 IF prep.status='cancelled' THEN RETURN 'cancelled'; END IF;
 IF prep.status<>'prepared' OR ord.status<>'awaiting_payment' OR ord.payment_status<>'pending' OR EXISTS(SELECT 1 FROM public.payment_attempts WHERE order_id=p_order) THEN RAISE EXCEPTION 'Cancelamento bloqueado: cobrança iniciada ou pedido alterado'; END IF;
 SELECT array_agg(i.id) INTO ids FROM public.inventory_reservations r JOIN public.inventory_items i ON i.id=r.inventory_item_id WHERE r.order_id=p_order AND r.status='active' AND i.status='reserved';
 UPDATE public.inventory_reservations SET status='expired' WHERE order_id=p_order AND status='active';
 INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,order_id,reason) SELECT id,product_id,batch_id,'reserved','available',p_order,'cancelamento da preparação Asaas sem cobrança' FROM public.inventory_items WHERE id=ANY(ids);
 UPDATE public.inventory_items SET status='available',reserved_until=NULL WHERE id=ANY(ids) AND status='reserved';
 UPDATE public.orders SET status='cancelled' WHERE id=p_order;
 UPDATE public.asaas_controlled_preparations SET status='cancelled',cancelled_at=now() WHERE order_id=p_order;
 UPDATE public.site_settings SET value='null'::jsonb,updated_by=p_actor,updated_at=now() WHERE key='payments.asaas_controlled_test' AND value->>'orderId'=p_order::text;
 INSERT INTO public.order_events(order_id,event_type,description,actor_user_id) VALUES(p_order,'asaas_preparation_cancelled','Preparação cancelada sem cobrança; reserva liberada.',p_actor);
 INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,after_data) VALUES(p_actor,'asaas.controlled.cancel','orders',p_order::text,jsonb_build_object('status','cancelled'));
 RETURN 'cancelled';
END $$;
REVOKE ALL ON FUNCTION public.asaas_cancel_preparation_service(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_cancel_preparation_service(uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.guard_asaas_preparation_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('asaas-controlled-preparation',0));
 SELECT status INTO s FROM public.asaas_controlled_preparations WHERE order_id=NEW.order_id FOR UPDATE;
 IF FOUND THEN
  IF s<>'payment_authorized' OR NEW.method<>'pix' OR NEW.environment<>'production' OR NEW.external_reference IS DISTINCT FROM 'asaas-prd-pending:'||NEW.order_id::text THEN RAISE EXCEPTION 'Preparação não autoriza cobrança; nova autorização necessária'; END IF;
  UPDATE public.asaas_controlled_preparations SET status='creation_started' WHERE order_id=NEW.order_id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_asaas_preparation_payment() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_asaas_preparation_payment() TO service_role;
CREATE TRIGGER guard_asaas_preparation_payment BEFORE INSERT ON public.payment_attempts FOR EACH ROW EXECUTE FUNCTION public.guard_asaas_preparation_payment();
;

-- >>> source: 0020_sms_brasil_readonly_foundation.sql
CREATE TABLE public.sms_services (
 code text PRIMARY KEY CHECK(code ~ '^[a-zA-Z0-9_-]{1,40}$'), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100), country_code text NOT NULL DEFAULT '73' CHECK(country_code='73'), available integer NOT NULL DEFAULT 0 CHECK(available>=0), price_cents integer NOT NULL DEFAULT 100 CHECK(price_cents=100), allowed boolean NOT NULL DEFAULT false, popular boolean NOT NULL DEFAULT false, verified boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sms_services TO anon, authenticated;
GRANT ALL ON public.sms_services TO service_role;
ALTER TABLE public.sms_services ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_catalog_public ON public.sms_services FOR SELECT TO anon,authenticated USING(allowed AND verified);
CREATE TABLE public.sms_service_costs (
 service_code text PRIMARY KEY REFERENCES public.sms_services(code), cost_usd numeric(16,8) NOT NULL CHECK(cost_usd>0), usd_brl numeric(16,8) NOT NULL CHECK(usd_brl>0), cost_cents bigint NOT NULL CHECK(cost_cents>0), margin_cents bigint NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.sms_service_costs TO service_role;
ALTER TABLE public.sms_service_costs ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sms_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), max_cost_usd numeric(16,8) CHECK(max_cost_usd>0), usd_brl numeric(16,8) CHECK(usd_brl>0), minimum_margin_cents integer NOT NULL DEFAULT 0 CHECK(minimum_margin_cents BETWEEN 0 AND 99), allowed_services text[] NOT NULL DEFAULT '{}', country_verified boolean NOT NULL DEFAULT false, catalog_verified boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid
);
GRANT ALL ON public.sms_settings TO service_role;
ALTER TABLE public.sms_settings ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sms_activations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, service_code text NOT NULL REFERENCES public.sms_services(code), service_name text NOT NULL, provider_activation_id text UNIQUE, phone text CHECK(phone IS NULL OR phone ~ '^\+55[0-9]{10,11}$'), sms_code text CHECK(sms_code IS NULL OR length(sms_code) BETWEEN 1 AND 100), status text NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','awaiting','received','finished','cancelled','expired','review','failed')), price_cents integer NOT NULL DEFAULT 100 CHECK(price_cents=100), environment text NOT NULL DEFAULT 'production' CHECK(environment IN ('production','sandbox')), idempotency_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), received_at timestamptz, expires_at timestamptz, last_checked_at timestamptz, UNIQUE(user_id,idempotency_key)
);
GRANT SELECT ON public.sms_activations TO authenticated;
GRANT ALL ON public.sms_activations TO service_role;
ALTER TABLE public.sms_activations ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_owner_read ON public.sms_activations FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE INDEX sms_activations_owner_created ON public.sms_activations(user_id,created_at DESC);
CREATE TABLE public.sms_activation_finance (
 activation_id uuid PRIMARY KEY REFERENCES public.sms_activations(id), cost_usd numeric(16,8), usd_brl numeric(16,8), cost_cents bigint, margin_cents bigint, ledger_id uuid REFERENCES public.wallet_ledger(id), refund_ledger_id uuid REFERENCES public.wallet_ledger(id), provider_refund_confirmed boolean NOT NULL DEFAULT false
);
GRANT ALL ON public.sms_activation_finance TO service_role;
ALTER TABLE public.sms_activation_finance ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sms_favorites (
 user_id uuid NOT NULL, service_code text NOT NULL REFERENCES public.sms_services(code), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,service_code)
);
GRANT SELECT,INSERT,DELETE ON public.sms_favorites TO authenticated;
GRANT ALL ON public.sms_favorites TO service_role;
ALTER TABLE public.sms_favorites ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_favorites_owner_read ON public.sms_favorites FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY sms_favorites_owner_insert ON public.sms_favorites FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.sms_services s WHERE s.code=service_code AND s.allowed AND s.verified));
CREATE POLICY sms_favorites_owner_delete ON public.sms_favorites FOR DELETE TO authenticated USING(user_id=auth.uid());
CREATE TABLE public.sms_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), activation_id uuid REFERENCES public.sms_activations(id), actor_id uuid, kind text NOT NULL CHECK(length(kind)<=80), description text NOT NULL CHECK(length(description)<=300), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.sms_events TO service_role;
ALTER TABLE public.sms_events ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sms_rate_limits (
 scope text PRIMARY KEY, window_start timestamptz NOT NULL DEFAULT now(), hits integer NOT NULL DEFAULT 0
);
GRANT ALL ON public.sms_rate_limits TO service_role;
ALTER TABLE public.sms_rate_limits ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.sms_take_rate_slot(p_scope text,p_limit integer,p_seconds integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.sms_rate_limits%ROWTYPE;
BEGIN
 IF length(p_scope)>160 OR p_limit NOT BETWEEN 1 AND 100 OR p_seconds NOT BETWEEN 1 AND 3600 THEN RAISE EXCEPTION 'INVALID_RATE_LIMIT'; END IF;
 INSERT INTO public.sms_rate_limits(scope) VALUES(p_scope) ON CONFLICT DO NOTHING;
 SELECT * INTO r FROM public.sms_rate_limits WHERE scope=p_scope FOR UPDATE;
 IF r.window_start<=now()-make_interval(secs=>p_seconds) THEN UPDATE public.sms_rate_limits SET window_start=now(),hits=1 WHERE scope=p_scope; RETURN true; END IF;
 IF r.hits>=p_limit THEN RETURN false; END IF;
 UPDATE public.sms_rate_limits SET hits=hits+1 WHERE scope=p_scope; RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.sms_take_rate_slot(text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sms_take_rate_slot(text,integer,integer) TO service_role;
COMMENT ON TABLE public.sms_activation_finance IS 'SMS internal costs only; no wallet mutation functions are enabled. Financial release requires explicit authorization.';
COMMENT ON TABLE public.sms_activations IS 'Preparation only: no provider acquisition enabled. Owner read-only; no QA rows in hosted data.';
;

-- >>> source: 0021_reserve_only_active_batches.sql
CREATE OR REPLACE FUNCTION public.reserve_inventory_items_service(p_product_id integer, p_quantity integer, p_order_id uuid, p_minutes integer DEFAULT 20)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_ids uuid[]; v_count integer; v_expires timestamptz := now() + make_interval(mins => greatest(p_minutes, 1));
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  SELECT array_agg(id) INTO v_ids FROM (
    SELECT i.id FROM public.inventory_items i
    JOIN public.inventory_batches b ON b.id = i.batch_id AND b.status = 'active'
    WHERE i.product_id = p_product_id AND i.status = 'available'
    ORDER BY i.created_at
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

CREATE OR REPLACE FUNCTION public.sync_product_stock_from_inventory()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE pid integer := coalesce(NEW.product_id, OLD.product_id);
BEGIN
  UPDATE public.products p SET stock = (
    SELECT count(*) FROM public.inventory_items i
    JOIN public.inventory_batches b ON b.id = i.batch_id AND b.status = 'active'
    WHERE i.product_id = pid AND i.status = 'available')
   WHERE p.id = pid AND p.delivery_type = 'digital_stock';
  RETURN NULL;
END $function$;

DROP TRIGGER IF EXISTS inventory_batches_sync_stock ON public.inventory_batches;
CREATE TRIGGER inventory_batches_sync_stock AFTER UPDATE OF status ON public.inventory_batches
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.sync_product_stock_from_inventory();
;

-- >>> source: 0022_internal_control_records.sql
CREATE TABLE public.internal_control_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NULL,
  inventory_item_id uuid NULL,
  name text NOT NULL DEFAULT '',
  platform text NULL,
  identifier text NULL,
  batch_label text NULL,
  status text NOT NULL DEFAULT 'stored' CHECK (status IN ('stored','review','not_for_sale')),
  notes text NULL,
  archived_at timestamptz NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.internal_control_records IS 'Anotações internas do Admin; nunca alteram estoque vendável.';
CREATE UNIQUE INDEX internal_control_records_item_active ON public.internal_control_records(inventory_item_id) WHERE inventory_item_id IS NOT NULL AND archived_at IS NULL;
GRANT ALL ON public.internal_control_records TO service_role;
REVOKE ALL ON public.internal_control_records FROM anon, authenticated;
ALTER TABLE public.internal_control_records ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER internal_control_records_updated BEFORE UPDATE ON public.internal_control_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
;

-- >>> source: 0023_product_delivery_formats.sql
CREATE TABLE public.product_delivery_formats (
  product_id bigint PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  separator text NOT NULL CHECK (char_length(separator) BETWEEN 1 AND 5),
  fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'array'),
  confirmed boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.product_delivery_formats IS 'Formato confirmado das unidades entregues por produto (nomes, ordem e campos protegidos). Somente leitura de apresentação; nunca altera entregas.';
GRANT ALL ON public.product_delivery_formats TO service_role;
ALTER TABLE public.product_delivery_formats ENABLE ROW LEVEL SECURITY;
;

-- >>> source: 0024_delivery_format_versioning_and_snapshot.sql
ALTER TABLE public.product_delivery_formats
  ADD COLUMN IF NOT EXISTS unit_separator text,
  ADD COLUMN IF NOT EXISTS unit_type text,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION public.deliver_inventory_item_service(p_order_item_id uuid, p_environment text DEFAULT 'production'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE oi public.order_items%ROWTYPE; o public.orders%ROWTYPE; d public.order_item_deliveries%ROWTYPE; ids uuid[]; u record; units jsonb := '[]'; text_value text := ''; result_id uuid; sb boolean; fmt public.product_delivery_formats%ROWTYPE; payload jsonb;
BEGIN
 SELECT * INTO oi FROM public.order_items WHERE id=p_order_item_id;
 SELECT * INTO o FROM public.orders WHERE id=oi.order_id FOR UPDATE;
 IF o.id IS NULL THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 IF o.environment IS DISTINCT FROM p_environment OR o.payment_status<>'confirmed' OR o.status IN ('cancelled','refunded','charged_back') THEN RETURN NULL; END IF;
 SELECT * INTO d FROM public.order_item_deliveries WHERE order_item_id=oi.id FOR UPDATE;
 IF d.status='delivered' THEN
   IF d.environment=o.environment AND public.digital_delivery_complete(d.secure_payload,oi.quantity) THEN RETURN d.id; END IF;
   RETURN NULL;
 END IF;
 SELECT is_sandbox INTO sb FROM public.products WHERE id=oi.product_id;
 IF coalesce(sb,false) IS DISTINCT FROM (o.environment='sandbox') THEN RETURN NULL; END IF;
 SELECT array_agg(id) INTO ids FROM (
 SELECT i.id FROM public.inventory_items i JOIN public.inventory_batches b ON b.id=i.batch_id JOIN public.inventory_reservations r ON r.inventory_item_id=i.id
 WHERE r.order_id=o.id AND r.status='active' AND i.status='reserved' AND i.product_id=oi.product_id AND b.product_id=oi.product_id AND b.environment=o.environment
 ORDER BY i.created_at,i.id FOR UPDATE OF i,r LIMIT oi.quantity
 ) selected;
 IF coalesce(cardinality(ids),0)<>oi.quantity THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.inventory_items WHERE id=ANY(ids) AND public.digital_delivery_value(secret_payload) IS NULL) THEN RETURN NULL; END IF;
 FOR u IN SELECT * FROM public.inventory_items WHERE id=ANY(ids) ORDER BY created_at,id LOOP
   units:=units||jsonb_build_array(jsonb_build_object('inventory_item_id',u.id,'value',public.digital_delivery_value(u.secret_payload)));
   text_value:=text_value||CASE WHEN text_value='' THEN '' ELSE E'\n\n' END||public.digital_delivery_value(u.secret_payload);
 END LOOP;
 UPDATE public.inventory_items SET status='sold',sold_order_item_id=oi.id,delivered_at=now(),reserved_until=NULL WHERE id=ANY(ids) AND status='reserved';
 UPDATE public.inventory_reservations SET status='consumed' WHERE inventory_item_id=ANY(ids) AND order_id=o.id AND status='active';
 payload:=jsonb_build_object('value',text_value,'units',units);
 -- Cópia do formato confirmado no momento da entrega: mudanças futuras no formato não reinterpretam esta entrega.
 SELECT * INTO fmt FROM public.product_delivery_formats WHERE product_id=oi.product_id AND confirmed;
 IF fmt.product_id IS NOT NULL THEN
   payload:=payload||jsonb_build_object('format',jsonb_build_object('separator',fmt.separator,'unit_separator',fmt.unit_separator,'unit_type',fmt.unit_type,'fields',fmt.fields,'version',fmt.version));
 END IF;
 INSERT INTO public.order_item_deliveries(order_item_id,status,secure_payload,available_at,delivered_at,environment,inventory_item_id)
 VALUES(oi.id,'delivered',payload,now(),now(),o.environment,ids[1])
 ON CONFLICT(order_item_id) DO UPDATE SET status=excluded.status,secure_payload=excluded.secure_payload,available_at=excluded.available_at,delivered_at=excluded.delivered_at,environment=excluded.environment,inventory_item_id=excluded.inventory_item_id RETURNING id INTO result_id;
 INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,order_id,reason)
 SELECT i.id,i.product_id,i.batch_id,'reserved','sold',o.id,'entrega do pedido' FROM public.inventory_items i WHERE i.id=ANY(ids);
 RETURN result_id;
END $function$;
;

-- >>> source: 0025_sanitize_handle_new_user_username.sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  requested_name text := coalesce(nullif(btrim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1));
  candidate text;
  conflicting_constraint text;
  attempt integer;
BEGIN
  -- Adequa o nome ao formato exigido por profiles_username_format (^[a-zA-Z0-9._-]{3,30}$),
  -- evitando falha de cadastro quando o nome digitado ou o prefixo do e-mail foge do padrao.
  requested_name := left(regexp_replace(requested_name, '[^a-zA-Z0-9._-]', '', 'g'), 30);
  IF length(requested_name) < 3 THEN
    requested_name := requested_name || substr(md5(new.id::text), 1, 3);
  END IF;
  candidate := requested_name;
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
$function$;
;

-- >>> source: 0026_create_delivery_format_models.sql
CREATE TABLE public.delivery_format_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  unit_type TEXT,
  separator TEXT NOT NULL,
  unit_separator TEXT,
  fields JSONB NOT NULL,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.delivery_format_models TO authenticated;
GRANT ALL ON public.delivery_format_models TO service_role;
ALTER TABLE public.delivery_format_models ENABLE ROW LEVEL SECURITY;
CREATE POLICY "catalog admins read delivery format models"
ON public.delivery_format_models FOR SELECT TO authenticated
USING (
  public.is_super_admin(auth.uid())
  OR public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'catalog_manager')
  OR public.has_role(auth.uid(), 'content_manager')
);
;

-- >>> source: 0027_binance_pay.sql
CREATE TABLE IF NOT EXISTS public.binance_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_trade_no text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('order','wallet_topup')),
  user_id uuid NOT NULL,
  order_id uuid,
  topup_id uuid,
  brl_cents bigint NOT NULL CHECK (brl_cents > 0),
  usdt_amount numeric(18,2) NOT NULL CHECK (usdt_amount > 0),
  rate_brl_per_usdt numeric(12,4) NOT NULL CHECK (rate_brl_per_usdt > 0),
  prepay_id text,
  checkout_url text,
  qrcode_link text,
  qr_content text,
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('creating','pending','paid','expired','cancelled','failed','review')),
  provider_status text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS binance_payments_status_idx ON public.binance_payments(status, created_at);
CREATE INDEX IF NOT EXISTS binance_payments_order_idx ON public.binance_payments(order_id);
CREATE INDEX IF NOT EXISTS binance_payments_topup_idx ON public.binance_payments(topup_id);
REVOKE ALL ON public.binance_payments FROM anon, authenticated;
GRANT ALL ON public.binance_payments TO service_role;
ALTER TABLE public.binance_payments ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS binance_payments_updated_at ON public.binance_payments;
CREATE TRIGGER binance_payments_updated_at BEFORE UPDATE ON public.binance_payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE public.binance_payments IS 'Binance Pay (USDT) charges for orders and wallet top-ups; service-role only. Rate snapshot preserved per charge.';

ALTER TABLE public.wallet_topups DROP CONSTRAINT IF EXISTS wallet_topups_provider_check;
ALTER TABLE public.wallet_topups ADD CONSTRAINT wallet_topups_provider_check CHECK (provider = ANY (ARRAY['asaas'::text, 'sicoob'::text, 'binance'::text]));
;

-- >>> source: 0028_wallet_pay_order_super_admin.sql
CREATE OR REPLACE FUNCTION public.wallet_pay_order_service(p_order uuid, p_user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private, pg_temp AS $$
DECLARE o public.orders%ROWTYPE; v_key text; entry uuid; last public.wallet_ledger%ROWTYPE; new_real bigint; ref text;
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
  PERFORM pg_advisory_xact_lock(hashtextextended(o.user_id::text || ':' || o.environment, 0));
  SELECT * INTO last FROM public.wallet_ledger wl WHERE wl.user_id = o.user_id AND wl.environment = o.environment ORDER BY wl.created_at DESC, wl.id DESC LIMIT 1;
  new_real := coalesce(last.real_balance_after_cents, 0) - o.total_cents;
  IF new_real < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents, real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment)
  VALUES (o.user_id, v_key, 'purchase', -o.total_cents, 0, new_real, coalesce(last.promo_balance_after_cents, 0), 'Pedido #' || o.order_number, 'order', o.id, '{}'::jsonb, o.environment)
  RETURNING id INTO entry;
  ref := 'wallet:' || entry;
  INSERT INTO public.payment_attempts (order_id, method, amount_cents, status, external_reference, environment)
  VALUES (o.id, 'wallet', o.total_cents, 'pending', ref, o.environment);
  RETURN private.pix_confirm_order(o.id, ref, o.total_cents, 'saldo da carteira');
END $$;
REVOKE ALL ON FUNCTION public.wallet_pay_order_service(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_pay_order_service(uuid, uuid) TO service_role;
;
