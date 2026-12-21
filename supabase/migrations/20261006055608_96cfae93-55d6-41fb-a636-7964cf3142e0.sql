CREATE OR REPLACE FUNCTION public.admin_account_security_service(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT jsonb_build_object(
    'created_at', u.created_at, 'updated_at', u.updated_at, 'email_confirmed_at', u.email_confirmed_at,
    'last_sign_in_at', u.last_sign_in_at, 'providers', u.raw_app_meta_data->'providers',
    'signup_meta_keys', (SELECT coalesce(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(coalesce(u.raw_user_meta_data,'{}'::jsonb)) k),
    'signup_meta_suspicious', (u.raw_user_meta_data ?| array['role','roles','is_admin','isAdmin','app_metadata']),
    'sessions', (SELECT coalesce(jsonb_agg(jsonb_build_object('created_at', s.created_at, 'updated_at', s.updated_at, 'ip', host(s.ip), 'user_agent', s.user_agent, 'aal', s.aal) ORDER BY s.created_at DESC), '[]'::jsonb) FROM auth.sessions s WHERE s.user_id = u.id),
    'mfa', (SELECT coalesce(jsonb_agg(jsonb_build_object('type', f.factor_type, 'status', f.status, 'created_at', f.created_at)), '[]'::jsonb) FROM auth.mfa_factors f WHERE f.user_id = u.id),
    'auth_events', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.payload->>'action', 'ip', a.ip_address) ORDER BY a.created_at DESC), '[]'::jsonb)
                    FROM (SELECT * FROM auth.audit_log_entries a WHERE a.payload->>'actor_id' = u.id::text ORDER BY a.created_at DESC LIMIT 100) a)
  ) FROM auth.users u WHERE u.id = p_user;
$$;
REVOKE ALL ON FUNCTION public.admin_account_security_service(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_account_security_service(uuid) TO service_role;