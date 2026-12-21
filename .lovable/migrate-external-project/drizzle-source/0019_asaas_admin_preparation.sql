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