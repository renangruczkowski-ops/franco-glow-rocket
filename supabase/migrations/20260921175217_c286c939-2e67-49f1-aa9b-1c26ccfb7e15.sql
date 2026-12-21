-- Regressão P1: gestão de papéis exclusiva do super_admin + endurecimento das funções de checagem.
-- Rollback manual descrito ao final.

-- 1) Permissão dedicada, exclusiva do super_admin.
DELETE FROM public.role_permissions WHERE permission = 'admin_roles:write' AND role <> 'super_admin'::public.app_role;
INSERT INTO public.role_permissions (role, permission)
SELECT 'super_admin'::public.app_role, 'admin_roles:write'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'super_admin'::public.app_role AND permission = 'admin_roles:write'
);

-- 2) has_role: SECURITY DEFINER necessário para as políticas, mas sem permitir
-- enumerar papéis de terceiros. Só responde sobre o próprio usuário, ou quando
-- chamado por um super_admin, ou por processos sem sessão (service_role).
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR _user_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.user_roles sr WHERE sr.user_id = auth.uid() AND sr.role = 'super_admin'::public.app_role)
    THEN EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = _user_id AND ur.role = _role)
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR _user_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.user_roles sr WHERE sr.user_id = auth.uid() AND sr.role = 'super_admin'::public.app_role)
    THEN EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = _user_id AND ur.role = 'super_admin'::public.app_role)
    ELSE false
  END;
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated, service_role;

-- ROLLBACK (manual):
-- DELETE FROM public.role_permissions WHERE permission = 'admin_roles:write';
-- (e reaplicar a versão anterior das funções has_role/is_super_admin da migration 20260921173722)
