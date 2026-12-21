ALTER TABLE public.api_integrations
  ADD COLUMN IF NOT EXISTS markup_basis_points integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS timeout_ms integer NOT NULL DEFAULT 15000,
  ADD COLUMN IF NOT EXISTS rate_limit_per_minute integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS notes text;

CREATE TABLE IF NOT EXISTS public.integration_logs (
  id uuid primary key default gen_random_uuid(),
  integration_id uuid references public.api_integrations(id) on delete cascade,
  provider text not null,
  operation text not null,
  outcome text not null CHECK (outcome = ANY (ARRAY['success','failure','timeout','rate_limited'])),
  duration_ms integer,
  message text,
  environment text not null default 'production' CHECK (environment = ANY (ARRAY['production','sandbox'])),
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS integration_logs_provider_idx ON public.integration_logs(provider, created_at desc);
GRANT ALL ON public.integration_logs TO service_role;
ALTER TABLE public.integration_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Integration logs denied to clients" ON public.integration_logs FOR SELECT TO authenticated USING (false);

INSERT INTO public.role_permissions (role, permission)
SELECT r::app_role, p FROM (VALUES ('super_admin'),('admin')) AS roles(r), (VALUES ('integrations:read'),('integrations:write'),('suppliers:review')) AS perms(p)
ON CONFLICT DO NOTHING;