
CREATE TABLE IF NOT EXISTS public.proxy_fulfillments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL UNIQUE REFERENCES public.proxy_subscriptions(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'awaiting_payment' CHECK (state IN ('awaiting_payment','payment_confirmed','purchase_authorized','purchase_in_flight','provisioned','purchase_failed','indeterminate','manual_review','compensation_pending')),
  payment_method text CHECK (payment_method IN ('wallet','pix')),
  payment_reference text,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  request_payload jsonb,
  supplier_order_uuid text,
  attempt_count integer NOT NULL DEFAULT 0,
  in_flight_since timestamptz,
  last_error_code text,
  last_error text,
  is_qa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.proxy_fulfillments TO service_role;
REVOKE ALL ON public.proxy_fulfillments FROM anon, authenticated;
ALTER TABLE public.proxy_fulfillments ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.proxy_fulfillment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fulfillment_id uuid NOT NULL REFERENCES public.proxy_fulfillments(id) ON DELETE RESTRICT,
  from_state text, to_state text NOT NULL,
  actor_user_id uuid, reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.proxy_fulfillment_events TO service_role;
REVOKE ALL ON public.proxy_fulfillment_events FROM anon, authenticated;
ALTER TABLE public.proxy_fulfillment_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.proxy_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.proxy_subscriptions(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL,
  supplier_proxy_id text NOT NULL,
  ciphertext text NOT NULL,
  iv text NOT NULL,
  key_version smallint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscription_id, supplier_proxy_id)
);
GRANT ALL ON public.proxy_credentials TO service_role;
REVOKE ALL ON public.proxy_credentials FROM anon, authenticated;
ALTER TABLE public.proxy_credentials ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.proxy_ip_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.proxy_subscriptions(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL,
  supplier_proxy_id text NOT NULL,
  ip inet, port integer,
  assigned_from timestamptz NOT NULL DEFAULT now(),
  assigned_until timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS proxy_ip_assignments_ip_idx ON public.proxy_ip_assignments (ip, assigned_from);
GRANT SELECT ON public.proxy_ip_assignments TO authenticated;
GRANT ALL ON public.proxy_ip_assignments TO service_role;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.proxy_ip_assignments FROM anon, authenticated;
ALTER TABLE public.proxy_ip_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner reads own IP timeline" ON public.proxy_ip_assignments;
CREATE POLICY "Owner reads own IP timeline" ON public.proxy_ip_assignments FOR SELECT TO authenticated USING (owner_id = auth.uid());

-- Execução única: só passa de purchase_authorized para purchase_in_flight uma vez.
CREATE OR REPLACE FUNCTION public.proxy_fulfillment_claim(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.proxy_fulfillments
     SET state = 'purchase_in_flight', in_flight_since = now(), attempt_count = attempt_count + 1, updated_at = now()
   WHERE id = p_id AND state = 'purchase_authorized';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 1 THEN
    INSERT INTO public.proxy_fulfillment_events (fulfillment_id, from_state, to_state, reason) VALUES (p_id, 'purchase_authorized', 'purchase_in_flight', 'claim');
  END IF;
  RETURN n = 1;
END $$;
REVOKE ALL ON FUNCTION public.proxy_fulfillment_claim(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_fulfillment_claim(uuid) TO service_role;
