CREATE OR REPLACE FUNCTION public.block_audit_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'O log de auditoria é imutável.';
END;
$$;

DROP TRIGGER IF EXISTS admin_audit_log_immutable ON public.admin_audit_log;
CREATE TRIGGER admin_audit_log_immutable
  BEFORE UPDATE OR DELETE ON public.admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.block_audit_mutation();

CREATE TABLE IF NOT EXISTS public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  kind text not null,
  severity text not null default 'info' CHECK (severity = ANY (ARRAY['info','warning','critical'])),
  description text,
  ip_hash text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS security_events_created_idx ON public.security_events(created_at desc);
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Security events denied to clients" ON public.security_events FOR SELECT TO authenticated USING (false);