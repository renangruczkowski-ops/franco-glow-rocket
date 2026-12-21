ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_qa_account boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.guard_profile_qa_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_qa_account IS DISTINCT FROM OLD.is_qa_account
     AND auth.uid() IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.user_roles r
       WHERE r.user_id = auth.uid() AND r.role = 'super_admin'::public.app_role
     ) THEN
    RAISE EXCEPTION 'Only super admins can change is_qa_account';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_profile_qa_flag ON public.profiles;
CREATE TRIGGER guard_profile_qa_flag
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_qa_flag();

UPDATE public.profiles p
SET is_qa_account = true
FROM auth.users u
WHERE u.id = p.user_id
  AND u.email IN ('qa.cliente@francoqa.dev','qa.admin@francoqa.dev','qa.superadmin@francoqa.dev');

INSERT INTO public.admin_audit_log (actor_user_id, action, entity_type, entity_id, reason, after_data)
SELECT u.id, 'qa.onboarding_bypass', 'profiles', u.id::text,
       'Liberação de contas exclusivas de QA/sandbox (sem CPF/celular reais)',
       jsonb_build_object('is_qa_account', true, 'email', u.email)
FROM auth.users u
WHERE u.email IN ('qa.cliente@francoqa.dev','qa.admin@francoqa.dev','qa.superadmin@francoqa.dev');