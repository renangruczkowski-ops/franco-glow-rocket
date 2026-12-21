ALTER TABLE public.inventory_batches ADD COLUMN IF NOT EXISTS link_generated_on date;

CREATE TABLE IF NOT EXISTS public.ops_alert_state (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.ops_alert_state FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ops_alert_state TO service_role;
ALTER TABLE public.ops_alert_state ENABLE ROW LEVEL SECURITY;