CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
CREATE OR REPLACE FUNCTION private.has_admin_access(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
$$;
CREATE OR REPLACE FUNCTION private.has_permission(_user_id uuid, _permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id AND (
      ur.role = 'super_admin' OR EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role = ur.role AND rp.permission = _permission)
    )
  )
$$;
REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_admin_access(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_admin_access(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_permission(uuid, text) TO authenticated, service_role;

ALTER POLICY "Admins view role definitions" ON public.role_permissions USING (private.has_admin_access(auth.uid()));
ALTER POLICY "Super admins manage roles" ON public.user_roles USING (private.has_role(auth.uid(),'super_admin')) WITH CHECK (private.has_role(auth.uid(),'super_admin'));
ALTER POLICY "Super admins manage permissions" ON public.role_permissions USING (private.has_role(auth.uid(),'super_admin')) WITH CHECK (private.has_role(auth.uid(),'super_admin'));
ALTER POLICY "Auditors view admin audit" ON public.admin_audit_log USING (private.has_permission(auth.uid(),'security:read') OR private.has_role(auth.uid(),'super_admin'));
ALTER POLICY "Admins view integrations" ON public.api_integrations USING (private.has_admin_access(auth.uid()));
ALTER POLICY "Super admins manage integrations" ON public.api_integrations USING (private.has_role(auth.uid(),'super_admin')) WITH CHECK (private.has_role(auth.uid(),'super_admin'));
ALTER POLICY "Security managers manage blocks" ON public.ip_block_rules USING (private.has_permission(auth.uid(),'security:write')) WITH CHECK (private.has_permission(auth.uid(),'security:write'));
ALTER POLICY "Partner managers view all" ON public.partners USING (private.has_permission(auth.uid(),'partners:write'));
ALTER POLICY "Partner managers write" ON public.partners USING (private.has_permission(auth.uid(),'partners:write')) WITH CHECK (private.has_permission(auth.uid(),'partners:write'));
ALTER POLICY "Catalog managers view all categories" ON public.product_categories USING (private.has_permission(auth.uid(),'catalog:read'));
ALTER POLICY "Catalog managers write categories" ON public.product_categories USING (private.has_permission(auth.uid(),'catalog:write')) WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));
ALTER POLICY "Catalog managers write images" ON public.product_images USING (private.has_permission(auth.uid(),'catalog:write')) WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));
ALTER POLICY "Catalog managers create products" ON public.products WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));
ALTER POLICY "Catalog managers update products" ON public.products USING (private.has_permission(auth.uid(),'catalog:write')) WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));
ALTER POLICY "Catalog managers view all products" ON public.products USING (private.has_permission(auth.uid(),'catalog:read'));
ALTER POLICY "Admins view referrals" ON public.referrals USING (private.has_admin_access(auth.uid()));
ALTER POLICY "Admins view all settings" ON public.site_settings USING (private.has_admin_access(auth.uid()));
ALTER POLICY "Content managers manage settings" ON public.site_settings USING (private.has_permission(auth.uid(),'content:write')) WITH CHECK (private.has_permission(auth.uid(),'content:write'));
ALTER POLICY "Catalog managers view suppliers" ON public.suppliers USING (private.has_permission(auth.uid(),'catalog:read'));
ALTER POLICY "Catalog managers write suppliers" ON public.suppliers USING (private.has_permission(auth.uid(),'catalog:write')) WITH CHECK (private.has_permission(auth.uid(),'catalog:write'));

REVOKE ALL ON FUNCTION public.claim_bootstrap_admin() FROM PUBLIC, anon, authenticated;
DROP FUNCTION public.claim_bootstrap_admin();
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_admin_access(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_permission(uuid, text) FROM PUBLIC, anon, authenticated;
DROP FUNCTION public.has_role(uuid, public.app_role);
DROP FUNCTION public.has_admin_access(uuid);
DROP FUNCTION public.has_permission(uuid, text);

CREATE POLICY "Bootstrap allowlist denied to clients" ON public.admin_bootstrap_allowlist FOR SELECT TO authenticated USING (false);
CREATE POLICY "Inventory batches denied to clients" ON public.inventory_batches FOR SELECT TO authenticated USING (false);
CREATE POLICY "Inventory items denied to clients" ON public.inventory_items FOR SELECT TO authenticated USING (false);
CREATE POLICY "Inventory reservations denied to clients" ON public.inventory_reservations FOR SELECT TO authenticated USING (false);
CREATE POLICY "Payment events denied to clients" ON public.payment_webhook_events FOR SELECT TO authenticated USING (false);