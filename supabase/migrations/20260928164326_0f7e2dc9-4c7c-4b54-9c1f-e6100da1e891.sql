CREATE TABLE public.wallet_topups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed','cancelled')),
  provider text NOT NULL DEFAULT 'asaas' CHECK (provider = 'asaas'),
  provider_payment_id text UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('production','sandbox')),
  failure_reason text,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.wallet_topups TO authenticated;
GRANT ALL ON public.wallet_topups TO service_role;
ALTER TABLE public.wallet_topups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own wallet topups" ON public.wallet_topups FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE INDEX wallet_topups_user_created_idx ON public.wallet_topups(user_id, created_at DESC);
CREATE TRIGGER wallet_topups_set_updated_at BEFORE UPDATE ON public.wallet_topups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION private.confirm_wallet_topup(
  _topup_id uuid,
  _received_cents bigint,
  _provider_status text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  _topup public.wallet_topups%ROWTYPE;
  _last public.wallet_ledger%ROWTYPE;
  _new_real bigint;
BEGIN
  SELECT * INTO _topup FROM public.wallet_topups WHERE id = _topup_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF _topup.status = 'confirmed' THEN RETURN true; END IF;
  IF _topup.status <> 'pending' THEN RETURN false; END IF;
  IF _received_cents < _topup.amount_cents THEN
    UPDATE public.wallet_topups SET failure_reason = 'Valor recebido menor que o valor da recarga.' WHERE id = _topup.id;
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_topup.user_id::text || ':' || _topup.environment, 0));
  SELECT * INTO _last FROM public.wallet_ledger
    WHERE user_id = _topup.user_id AND environment = _topup.environment
    ORDER BY created_at DESC, id DESC LIMIT 1;
  _new_real := coalesce(_last.real_balance_after_cents, 0) + _topup.amount_cents;

  INSERT INTO public.wallet_ledger (
    user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents,
    real_balance_after_cents, promo_balance_after_cents, description,
    reference_type, reference_id, metadata, environment
  ) VALUES (
    _topup.user_id, 'asaas-topup:' || _topup.id::text, 'topup', _topup.amount_cents, 0,
    _new_real, coalesce(_last.promo_balance_after_cents, 0), 'Recarga PIX confirmada',
    'wallet_topup', _topup.id, jsonb_build_object('provider', 'asaas', 'provider_status', _provider_status), _topup.environment
  ) ON CONFLICT (idempotency_key) DO NOTHING;

  UPDATE public.wallet_topups
    SET status = 'confirmed', confirmed_at = coalesce(confirmed_at, now()), failure_reason = NULL
    WHERE id = _topup.id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION private.confirm_wallet_topup(uuid,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.confirm_wallet_topup(uuid,bigint,text) TO service_role;