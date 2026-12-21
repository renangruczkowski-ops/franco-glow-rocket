CREATE TABLE public.asaas_sandbox_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asaas_payment_id text UNIQUE,
  value_cents integer NOT NULL CHECK (value_cents BETWEEN 500 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed')),
  provider_status text,
  confirm_count integer NOT NULL DEFAULT 0,
  confirmed_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.asaas_sandbox_tests TO service_role;
ALTER TABLE public.asaas_sandbox_tests ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.asaas_sandbox_webhook_log (
  id bigserial PRIMARY KEY,
  event_id text UNIQUE,
  event_type text,
  payment_id text,
  outcome text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.asaas_sandbox_webhook_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.asaas_sandbox_webhook_log_id_seq TO service_role;
ALTER TABLE public.asaas_sandbox_webhook_log ENABLE ROW LEVEL SECURITY;

-- Confirmação atômica: só muda de pending para confirmed uma vez.
CREATE OR REPLACE FUNCTION public.asaas_sandbox_confirm(p_payment_id text, p_received_cents integer, p_provider_status text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_rows integer;
BEGIN
  UPDATE public.asaas_sandbox_tests
     SET status = 'confirmed', confirmed_at = now(), confirm_count = confirm_count + 1, provider_status = p_provider_status
   WHERE asaas_payment_id = p_payment_id AND status = 'pending' AND p_received_cents >= value_cents;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END $$;
REVOKE ALL ON FUNCTION public.asaas_sandbox_confirm(text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_sandbox_confirm(text, integer, text) TO service_role;