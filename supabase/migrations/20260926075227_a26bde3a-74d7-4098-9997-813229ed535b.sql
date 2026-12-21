-- Protege campos internos de public.profiles (P0 segurança). Reversível: ver rollback no relatório.
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT INSERT (user_id, username, email, phone, cpf, display_name, avatar_url) ON public.profiles TO authenticated;
GRANT UPDATE (username, display_name, phone, avatar_url, cpf) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

DROP POLICY IF EXISTS "Users can delete their own profile" ON public.profiles;

CREATE OR REPLACE FUNCTION public.guard_profile_internal_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW; -- service_role / triggers internos (signup, Admin) seguem livres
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

DROP TRIGGER IF EXISTS guard_profile_internal_fields ON public.profiles;
CREATE TRIGGER guard_profile_internal_fields
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_internal_fields();