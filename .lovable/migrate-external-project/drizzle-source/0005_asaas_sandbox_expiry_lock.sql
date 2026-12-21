-- lovable-cron-fallback-reviewed: same armed-only-while-pending job; adds a shared lock so arming and disarming cannot race.
CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_arm()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.environment = 'sandbox' AND NEW.status = 'pending' AND NEW.external_reference LIKE 'asaas-sbx:%' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('asaas-sandbox-expire', 0));
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'asaas-sandbox-expire') THEN
      PERFORM cron.schedule('asaas-sandbox-expire', '* * * * *',
        $job$select net.http_post(url:='https://project--b305bf3f-1675-44e3-b318-b868a2ca7087-dev.lovable.app/api/public/cron/asaas-sandbox-expire', headers:='{"Content-Type":"application/json"}'::jsonb, body:='{}'::jsonb)$job$);
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_disarm_if_drained()
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('asaas-sandbox-expire', 0));
  IF EXISTS (SELECT 1 FROM public.payment_attempts WHERE environment='sandbox' AND status='pending' AND external_reference LIKE 'asaas-sbx:%') THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='asaas-sandbox-expire') THEN PERFORM cron.unschedule('asaas-sandbox-expire'); END IF;
  RETURN true;
END $$;