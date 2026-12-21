-- lovable-cron-fallback-reviewed: 3-min PIX deadline needs server-side expiry with an Asaas DELETE call; job armed only while pending sandbox charges exist and unscheduled after drain.
CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_arm()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.environment = 'sandbox' AND NEW.status = 'pending' AND NEW.external_reference LIKE 'asaas-sbx:%'
     AND NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'asaas-sandbox-expire') THEN
    PERFORM cron.schedule('asaas-sandbox-expire', '* * * * *',
      $job$select net.http_post(url:='https://project--b305bf3f-1675-44e3-b318-b868a2ca7087-dev.lovable.app/api/public/cron/asaas-sandbox-expire', headers:='{"Content-Type":"application/json"}'::jsonb, body:='{}'::jsonb)$job$);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_asaas_sbx_expiry_arm ON public.payment_attempts;
CREATE TRIGGER trg_asaas_sbx_expiry_arm AFTER INSERT OR UPDATE OF external_reference, status ON public.payment_attempts
  FOR EACH ROW EXECUTE FUNCTION public.asaas_sbx_expiry_arm();

CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_disarm_if_drained()
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.payment_attempts WHERE environment='sandbox' AND status='pending' AND external_reference LIKE 'asaas-sbx:%') THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='asaas-sandbox-expire') THEN PERFORM cron.unschedule('asaas-sandbox-expire'); END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.asaas_sbx_expiry_disarm_if_drained() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_sbx_expiry_disarm_if_drained() TO service_role;
REVOKE ALL ON FUNCTION public.asaas_sbx_expiry_arm() FROM PUBLIC, anon, authenticated;