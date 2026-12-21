ALTER TABLE public.admin_audit_log ALTER COLUMN ip TYPE text USING ip::text;
ALTER TABLE public.security_activities ALTER COLUMN ip TYPE text USING ip::text;
ALTER TABLE public.security_events ALTER COLUMN ip TYPE text USING ip::text;
