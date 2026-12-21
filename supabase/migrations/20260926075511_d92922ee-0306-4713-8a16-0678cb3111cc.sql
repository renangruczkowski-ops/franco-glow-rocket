-- Corrige detecção do chamador: dentro de SECURITY DEFINER current_user é o dono da função.
-- Usa o papel do JWT da requisição (PostgREST), que não muda com SECURITY DEFINER.
CREATE OR REPLACE FUNCTION public.guard_profile_internal_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text; v_role text;
BEGIN
  v_role := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), '')
  );
  -- Sem JWT (trigger de cadastro, jobs internos) ou service_role (servidor Admin): livre.
  IF v_role IS NULL OR v_role NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = NEW.user_id;
    NEW.email := coalesce(v_email, NEW.email);
    NEW.account_status := 'active';
    NEW.blocked_at := NULL;
    NEW.blocked_reason := NULL;
    NEW.is_qa_account := false;
    NEW.referral_code := NULL;
  ELSE
    NEW.user_id := OLD.user_id; NEW.email := OLD.email; NEW.created_at := OLD.created_at;
    NEW.account_status := OLD.account_status; NEW.blocked_at := OLD.blocked_at;
    NEW.blocked_reason := OLD.blocked_reason; NEW.is_qa_account := OLD.is_qa_account;
    NEW.referral_code := OLD.referral_code;
  END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.guard_profile_internal_fields() FROM PUBLIC, anon, authenticated;