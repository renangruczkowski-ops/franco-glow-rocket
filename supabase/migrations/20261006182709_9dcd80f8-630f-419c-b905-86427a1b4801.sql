ALTER TABLE public.admin_audit_log ADD COLUMN IF NOT EXISTS ip inet;
ALTER TABLE public.security_activities ADD COLUMN IF NOT EXISTS ip inet;
ALTER TABLE public.security_events ADD COLUMN IF NOT EXISTS ip inet;

-- Para gravações feitas direto pelo navegador (papéis anon/authenticated), usa o IP que a
-- infraestrutura do banco recebeu. Gravações do servidor (service_role) informam o IP explicitamente.
CREATE OR REPLACE FUNCTION public.fill_client_ip()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text; h json; v text;
BEGIN
  IF NEW.ip IS NOT NULL THEN
    v_role := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
    IF v_role IN ('anon', 'authenticated') THEN NEW.ip := NULL; ELSE RETURN NEW; END IF;
  END IF;
  v_role := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  IF v_role NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  BEGIN
    h := nullif(current_setting('request.headers', true), '')::json;
    v := coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip');
    NEW.ip := nullif(btrim(v), '')::inet;
  EXCEPTION WHEN others THEN NEW.ip := NULL;
  END;
  RETURN NEW;
END $$;

CREATE TRIGGER security_activities_fill_ip BEFORE INSERT ON public.security_activities FOR EACH ROW EXECUTE FUNCTION public.fill_client_ip();
CREATE TRIGGER security_events_fill_ip BEFORE INSERT ON public.security_events FOR EACH ROW EXECUTE FUNCTION public.fill_client_ip();
CREATE TRIGGER admin_audit_log_fill_ip BEFORE INSERT ON public.admin_audit_log FOR EACH ROW EXECUTE FUNCTION public.fill_client_ip();

-- Auditoria continua imutável; a única alteração permitida é apagar o IP (retenção).
CREATE OR REPLACE FUNCTION public.block_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.ip IS NULL AND (to_jsonb(NEW) - 'ip') = (to_jsonb(OLD) - 'ip') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'O log de auditoria é imutável.';
END $$;

CREATE OR REPLACE FUNCTION public.purge_old_ips(retention_days integer DEFAULT 180)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.admin_audit_log SET ip = NULL WHERE ip IS NOT NULL AND created_at < now() - make_interval(days => retention_days);
  UPDATE public.security_activities SET ip = NULL WHERE ip IS NOT NULL AND created_at < now() - make_interval(days => retention_days);
  UPDATE public.security_events SET ip = NULL WHERE ip IS NOT NULL AND created_at < now() - make_interval(days => retention_days);
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_old_ips(integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fill_client_ip() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('purge-old-ips-daily', '27 6 * * *', $$SELECT public.purge_old_ips(180)$$);