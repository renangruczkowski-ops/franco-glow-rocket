-- Both helpers scope role inspection to the caller (or an existing Super Admin).
-- Restore authenticated invocation needed by Notion server checks and coupon RLS;
-- anonymous callers remain blocked. No role assignments or application data change.
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;