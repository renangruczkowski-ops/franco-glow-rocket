ALTER TABLE public.admin_audit_log ALTER COLUMN ip TYPE text USING ip::text;
ALTER TABLE public.security_activities ALTER COLUMN ip TYPE text USING ip::text;
ALTER TABLE public.security_events ALTER COLUMN ip TYPE text USING ip::text;
CREATE OR REPLACE FUNCTION public.fill_client_ip()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text; h json; v text;
BEGIN
  v_role := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  IF v_role IN ('anon', 'authenticated') THEN
    NEW.ip := NULL; -- nunca aceita IP informado pelo navegador
    BEGIN
      h := nullif(current_setting('request.headers', true), '')::json;
      v := coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip');
      NEW.ip := host(nullif(btrim(v), '')::inet);
    EXCEPTION WHEN others THEN NEW.ip := NULL;
    END;
  ELSIF NEW.ip IS NOT NULL THEN
    BEGIN NEW.ip := host(NEW.ip::inet); EXCEPTION WHEN others THEN NEW.ip := NULL; END;
  END IF;
  RETURN NEW;
END $$;