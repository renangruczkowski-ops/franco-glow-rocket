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