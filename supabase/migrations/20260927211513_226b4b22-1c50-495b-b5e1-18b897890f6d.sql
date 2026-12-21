ALTER TABLE public.proxy_supplier_catalog
  ADD COLUMN IF NOT EXISTS detail jsonb,
  ADD COLUMN IF NOT EXISTS supplier_options jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS detail_fetched_at timestamptz;

CREATE TABLE IF NOT EXISTS public.proxy_supplier_cache (
  provider text NOT NULL,
  cache_key text NOT NULL,
  body jsonb NOT NULL DEFAULT '{}'::jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (provider, cache_key)
);
GRANT ALL ON public.proxy_supplier_cache TO service_role;
REVOKE ALL ON public.proxy_supplier_cache FROM anon, authenticated;
ALTER TABLE public.proxy_supplier_cache ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.proxy_supplier_backoff (
  provider text PRIMARY KEY,
  blocked_until timestamptz NOT NULL
);
GRANT ALL ON public.proxy_supplier_backoff TO service_role;
REVOKE ALL ON public.proxy_supplier_backoff FROM anon, authenticated;
ALTER TABLE public.proxy_supplier_backoff ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.proxy_supplier_take_slot(p_provider text, p_limit integer)
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_calls integer; v_window timestamptz := date_trunc('minute', now()); v_until timestamptz;
BEGIN
  SELECT blocked_until INTO v_until FROM public.proxy_supplier_backoff WHERE provider = p_provider;
  IF v_until IS NOT NULL AND v_until > now() THEN RETURN GREATEST(1, ceil(extract(epoch from v_until - now()))::integer); END IF;
  INSERT INTO public.proxy_supplier_rate_limit(provider, window_start, calls) VALUES (p_provider, v_window, 1)
  ON CONFLICT (provider, window_start) DO UPDATE SET calls = proxy_supplier_rate_limit.calls + 1
  RETURNING calls INTO v_calls;
  DELETE FROM public.proxy_supplier_rate_limit WHERE provider = p_provider AND window_start < v_window - interval '10 minutes';
  IF v_calls > p_limit THEN RETURN 60 - extract(second from now())::integer; END IF;
  RETURN 0;
END; $$;
REVOKE EXECUTE ON FUNCTION public.proxy_supplier_take_slot(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_supplier_take_slot(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.proxy_supplier_set_backoff(p_provider text, p_seconds integer)
RETURNS void LANGUAGE sql SET search_path = public AS $$
  INSERT INTO public.proxy_supplier_backoff(provider, blocked_until)
  VALUES (p_provider, now() + make_interval(secs => LEAST(GREATEST(p_seconds, 1), 3600)))
  ON CONFLICT (provider) DO UPDATE SET blocked_until = EXCLUDED.blocked_until;
$$;
REVOKE EXECUTE ON FUNCTION public.proxy_supplier_set_backoff(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_supplier_set_backoff(text, integer) TO service_role;