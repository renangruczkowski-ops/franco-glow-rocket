DROP POLICY IF EXISTS "Super admins insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins delete roles" ON public.user_roles;
CREATE POLICY "Super admins insert roles" ON public.user_roles FOR INSERT TO authenticated WITH CHECK (private.has_role(auth.uid(), 'super_admin'::app_role));
CREATE POLICY "Super admins update roles" ON public.user_roles FOR UPDATE TO authenticated USING (private.has_role(auth.uid(), 'super_admin'::app_role)) WITH CHECK (private.has_role(auth.uid(), 'super_admin'::app_role));
CREATE POLICY "Super admins delete roles" ON public.user_roles FOR DELETE TO authenticated USING (private.has_role(auth.uid(), 'super_admin'::app_role));
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO service_role;
-- Rollback: recreate policies with public.is_super_admin(auth.uid()) and GRANT EXECUTE ... TO authenticated.