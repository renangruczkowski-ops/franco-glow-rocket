CREATE TABLE IF NOT EXISTS public.proxy_supplier_catalog (
  slug text PRIMARY KEY,
  provider text NOT NULL DEFAULT 'proxybr',
  kind text NOT NULL DEFAULT 'unknown',
  supplier_name text NOT NULL DEFAULT '',
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  cost_cents bigint,
  available boolean NOT NULL DEFAULT true,
  content_hash text NOT NULL DEFAULT '',
  fetched_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.proxy_supplier_catalog TO service_role;
REVOKE ALL ON public.proxy_supplier_catalog FROM anon, authenticated;
ALTER TABLE public.proxy_supplier_catalog ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS proxy_supplier_catalog_set_updated_at ON public.proxy_supplier_catalog;
CREATE TRIGGER proxy_supplier_catalog_set_updated_at BEFORE UPDATE ON public.proxy_supplier_catalog FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.proxy_supplier_rate_limit (
  provider text NOT NULL,
  window_start timestamptz NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, window_start)
);
GRANT ALL ON public.proxy_supplier_rate_limit TO service_role;
REVOKE ALL ON public.proxy_supplier_rate_limit FROM anon, authenticated;
ALTER TABLE public.proxy_supplier_rate_limit ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.proxy_supplier_take_slot(p_provider text, p_limit integer)
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_calls integer; v_window timestamptz := date_trunc('minute', now());
BEGIN
  INSERT INTO public.proxy_supplier_rate_limit(provider, window_start, calls) VALUES (p_provider, v_window, 1)
  ON CONFLICT (provider, window_start) DO UPDATE SET calls = proxy_supplier_rate_limit.calls + 1
  RETURNING calls INTO v_calls;
  DELETE FROM public.proxy_supplier_rate_limit WHERE provider = p_provider AND window_start < v_window - interval '10 minutes';
  IF v_calls > p_limit THEN RETURN 60 - extract(second from now())::integer; END IF;
  RETURN 0;
END; $$;
REVOKE EXECUTE ON FUNCTION public.proxy_supplier_take_slot(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_supplier_take_slot(text, integer) TO service_role;

ALTER TABLE public.proxy_plans
  ADD COLUMN IF NOT EXISTS supplier_slug text,
  ADD COLUMN IF NOT EXISTS product_kind text NOT NULL DEFAULT 'datacenter',
  ADD COLUMN IF NOT EXISTS options jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS price_source text NOT NULL DEFAULT 'manual';
CREATE UNIQUE INDEX IF NOT EXISTS proxy_plans_supplier_slug_key ON public.proxy_plans(supplier_slug) WHERE supplier_slug IS NOT NULL;