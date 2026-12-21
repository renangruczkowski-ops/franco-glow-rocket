CREATE TABLE public.sms_services (
 code text PRIMARY KEY CHECK(code ~ '^[a-zA-Z0-9_-]{1,40}$'), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100), country_code text NOT NULL DEFAULT '73' CHECK(country_code='73'), available integer NOT NULL DEFAULT 0 CHECK(available>=0), price_cents integer NOT NULL DEFAULT 100 CHECK(price_cents=100), allowed boolean NOT NULL DEFAULT false, popular boolean NOT NULL DEFAULT false, verified boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sms_services TO anon, authenticated;
GRANT ALL ON public.sms_services TO service_role;
ALTER TABLE public.sms_services ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_catalog_public ON public.sms_services FOR SELECT TO anon,authenticated USING(allowed AND verified);
CREATE TABLE public.sms_service_costs (
 service_code text PRIMARY KEY REFERENCES public.sms_services(code), cost_usd numeric(16,8) NOT NULL CHECK(cost_usd>0), usd_brl numeric(16,8) NOT NULL CHECK(usd_brl>0), cost_cents bigint NOT NULL CHECK(cost_cents>0), margin_cents bigint NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.sms_service_costs TO service_role;
ALTER TABLE public.sms_service_costs ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sms_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), max_cost_usd numeric(16,8) CHECK(max_cost_usd>0), usd_brl numeric(16,8) CHECK(usd_brl>0), minimum_margin_cents integer NOT NULL DEFAULT 0 CHECK(minimum_margin_cents BETWEEN 0 AND 99), allowed_services text[] NOT NULL DEFAULT '{}', country_verified boolean NOT NULL DEFAULT false, catalog_verified boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid
);
GRANT ALL ON public.sms_settings TO service_role;
ALTER TABLE public.sms_settings ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sms_activations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, service_code text NOT NULL REFERENCES public.sms_services(code), service_name text NOT NULL, provider_activation_id text UNIQUE, phone text CHECK(phone IS NULL OR phone ~ '^\+55[0-9]{10,11}$'), sms_code text CHECK(sms_code IS NULL OR length(sms_code) BETWEEN 1 AND 100), status text NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','awaiting','received','finished','cancelled','expired','review','failed')), price_cents integer NOT NULL DEFAULT 100 CHECK(price_cents=100), environment text NOT NULL DEFAULT 'production' CHECK(environment IN ('production','sandbox')), idempotency_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), received_at timestamptz, expires_at timestamptz, last_checked_at timestamptz, UNIQUE(user_id,idempotency_key)
);
GRANT SELECT ON public.sms_activations TO authenticated;
GRANT ALL ON public.sms_activations TO service_role;
ALTER TABLE public.sms_activations ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_owner_read ON public.sms_activations FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE INDEX sms_activations_owner_created ON public.sms_activations(user_id,created_at DESC);
CREATE TABLE public.sms_activation_finance (
 activation_id uuid PRIMARY KEY REFERENCES public.sms_activations(id), cost_usd numeric(16,8), usd_brl numeric(16,8), cost_cents bigint, margin_cents bigint, ledger_id uuid REFERENCES public.wallet_ledger(id), refund_ledger_id uuid REFERENCES public.wallet_ledger(id), provider_refund_confirmed boolean NOT NULL DEFAULT false
);
GRANT ALL ON public.sms_activation_finance TO service_role;
ALTER TABLE public.sms_activation_finance ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sms_favorites (
 user_id uuid NOT NULL, service_code text NOT NULL REFERENCES public.sms_services(code), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,service_code)
);
GRANT SELECT,INSERT,DELETE ON public.sms_favorites TO authenticated;
GRANT ALL ON public.sms_favorites TO service_role;
ALTER TABLE public.sms_favorites ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_favorites_owner_read ON public.sms_favorites FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY sms_favorites_owner_insert ON public.sms_favorites FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.sms_services s WHERE s.code=service_code AND s.allowed AND s.verified));
CREATE POLICY sms_favorites_owner_delete ON public.sms_favorites FOR DELETE TO authenticated USING(user_id=auth.uid());
CREATE TABLE public.sms_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), activation_id uuid REFERENCES public.sms_activations(id), actor_id uuid, kind text NOT NULL CHECK(length(kind)<=80), description text NOT NULL CHECK(length(description)<=300), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.sms_events TO service_role;
ALTER TABLE public.sms_events ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.sms_rate_limits (
 scope text PRIMARY KEY, window_start timestamptz NOT NULL DEFAULT now(), hits integer NOT NULL DEFAULT 0
);
GRANT ALL ON public.sms_rate_limits TO service_role;
ALTER TABLE public.sms_rate_limits ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.sms_take_rate_slot(p_scope text,p_limit integer,p_seconds integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.sms_rate_limits%ROWTYPE;
BEGIN
 IF length(p_scope)>160 OR p_limit NOT BETWEEN 1 AND 100 OR p_seconds NOT BETWEEN 1 AND 3600 THEN RAISE EXCEPTION 'INVALID_RATE_LIMIT'; END IF;
 INSERT INTO public.sms_rate_limits(scope) VALUES(p_scope) ON CONFLICT DO NOTHING;
 SELECT * INTO r FROM public.sms_rate_limits WHERE scope=p_scope FOR UPDATE;
 IF r.window_start<=now()-make_interval(secs=>p_seconds) THEN UPDATE public.sms_rate_limits SET window_start=now(),hits=1 WHERE scope=p_scope; RETURN true; END IF;
 IF r.hits>=p_limit THEN RETURN false; END IF;
 UPDATE public.sms_rate_limits SET hits=hits+1 WHERE scope=p_scope; RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.sms_take_rate_slot(text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sms_take_rate_slot(text,integer,integer) TO service_role;
COMMENT ON TABLE public.sms_activation_finance IS 'SMS internal costs only; no wallet mutation functions are enabled. Financial release requires explicit authorization.';
COMMENT ON TABLE public.sms_activations IS 'Preparation only: no provider acquisition enabled. Owner read-only; no QA rows in hosted data.';