-- lovable-cron-fallback-reviewed: 3-minute PIX deadline must release stock within ~1 min; job armed only while a production Asaas PIX is pending and unscheduled after drain (same proven pattern as sandbox).
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_asaas_prd_order_uq ON public.payment_attempts (order_id)
  WHERE method = 'pix' AND environment = 'production' AND external_reference LIKE 'asaas-prd%' AND status IN ('pending','confirmed');
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_asaas_prd_ref_uq ON public.payment_attempts (external_reference)
  WHERE external_reference LIKE 'asaas-prd%';

CREATE OR REPLACE FUNCTION public.asaas_prd_expiry_arm()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.environment = 'production' AND NEW.status = 'pending' AND NEW.external_reference LIKE 'asaas-prd:%' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('asaas-prd-expire', 0));
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'asaas-prd-expire') THEN
      PERFORM cron.schedule('asaas-prd-expire', '* * * * *',
        $job$select net.http_post(url:='https://project--b305bf3f-1675-44e3-b318-b868a2ca7087.lovable.app/api/public/cron/asaas-expire', headers:='{"Content-Type":"application/json"}'::jsonb, body:='{}'::jsonb)$job$);
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.asaas_prd_expiry_disarm_if_drained()
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('asaas-prd-expire', 0));
  IF EXISTS (SELECT 1 FROM public.payment_attempts WHERE environment='production' AND status='pending' AND external_reference LIKE 'asaas-prd%') THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='asaas-prd-expire') THEN PERFORM cron.unschedule('asaas-prd-expire'); END IF;
  RETURN true;
END $function$;

REVOKE ALL ON FUNCTION public.asaas_prd_expiry_arm() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asaas_prd_expiry_disarm_if_drained() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_prd_expiry_disarm_if_drained() TO service_role;

DROP TRIGGER IF EXISTS trg_asaas_prd_expiry_arm ON public.payment_attempts;
CREATE TRIGGER trg_asaas_prd_expiry_arm AFTER INSERT OR UPDATE OF external_reference, status ON public.payment_attempts
  FOR EACH ROW EXECUTE FUNCTION public.asaas_prd_expiry_arm();