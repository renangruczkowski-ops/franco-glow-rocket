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
 IF NEW.environment='production' AND NEW.external_reference LIKE 'asaas-prd%' AND NEW.status IN ('pending','confirmed') THEN
 PERFORM pg_advisory_xact_lock(hashtextextended('asaas-prd-expire',0));
 IF EXISTS(SELECT 1 FROM public.asaas_scheduler_config WHERE id AND enabled)
 AND EXISTS(SELECT 1 FROM public.asaas_prd_recovery_candidates(1))
 AND NOT EXISTS(SELECT 1 FROM cron.job WHERE jobname='asaas-prd-expire') THEN
 PERFORM cron.schedule('asaas-prd-expire','* * * * *','select public.asaas_prd_dispatch()');
 END IF;
 END IF; RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.asaas_prd_expiry_disarm_if_drained()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('asaas-prd-expire',0));
 IF EXISTS(SELECT 1 FROM public.asaas_prd_recovery_candidates(1)) THEN RETURN false; END IF;
 IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='asaas-prd-expire') THEN PERFORM cron.unschedule('asaas-prd-expire'); END IF;
 RETURN true;
END; $$;
DROP TRIGGER IF EXISTS trg_asaas_prd_expiry_arm ON public.payment_attempts;
CREATE TRIGGER trg_asaas_prd_expiry_arm AFTER INSERT OR UPDATE OF external_reference,status,failure_reason ON public.payment_attempts FOR EACH ROW EXECUTE FUNCTION public.asaas_prd_expiry_arm();