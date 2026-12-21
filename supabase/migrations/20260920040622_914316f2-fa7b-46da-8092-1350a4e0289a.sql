INSERT INTO public.role_permissions (role, permission)
SELECT v.role::public.app_role, v.permission FROM (VALUES
  ('admin','cms:read'), ('admin','cms:write'),
  ('super_admin','cms:read'), ('super_admin','cms:write')
) AS v(role, permission)
ON CONFLICT DO NOTHING;