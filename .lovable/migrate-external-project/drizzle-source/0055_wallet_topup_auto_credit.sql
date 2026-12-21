CREATE TABLE public.wallet_topup_unlocks (
  user_id uuid PRIMARY KEY,
  unlocked_by uuid NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.wallet_topup_unlocks FROM anon, authenticated;
GRANT ALL ON public.wallet_topup_unlocks TO service_role;
ALTER TABLE public.wallet_topup_unlocks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.wallet_topup_eligible(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
  SELECT EXISTS (SELECT 1 FROM public.wallet_topups WHERE user_id = _user AND status = 'confirmed')
      OR EXISTS (SELECT 1 FROM public.wallet_topup_unlocks WHERE user_id = _user)
$$;

CREATE OR REPLACE FUNCTION public.wallet_topup_eligible_service(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
  SELECT private.wallet_topup_eligible(_user)
$$;
REVOKE ALL ON FUNCTION public.wallet_topup_eligible_service(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_topup_eligible_service(uuid) TO service_role;

-- Credita uma recarga já confirmada pelo banco (idempotente; mesma chave da aprovação manual).
CREATE OR REPLACE FUNCTION private.credit_provider_topup(_topup_id uuid, _note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _t public.wallet_topups%ROWTYPE; _last public.wallet_ledger%ROWTYPE; _status text;
BEGIN
  SELECT * INTO _t FROM public.wallet_topups WHERE id = _topup_id FOR UPDATE;
  IF _t.id IS NULL THEN RETURN 'not_found'; END IF;
  IF _t.status = 'confirmed' THEN RETURN 'already'; END IF;
  IF _t.status <> 'awaiting_review' OR coalesce(_t.received_cents,0) < _t.amount_cents THEN RETURN 'not_ready'; END IF;
  SELECT account_status INTO _status FROM public.profiles WHERE user_id = _t.user_id;
  IF _status = 'blocked' THEN RETURN 'held_blocked'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_t.user_id::text || ':' || _t.environment, 0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id = _t.user_id AND environment = _t.environment ORDER BY created_at DESC, id DESC LIMIT 1;
  PERFORM set_config('franco.ledger_origin', 'provider_confirmed_topup', true);
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents,
    real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment, actor_admin_id, adjustment_reason)
  VALUES (_t.user_id, 'asaas-topup:' || _t.id, 'topup', _t.amount_cents, 0,
    coalesce(_last.real_balance_after_cents,0) + _t.amount_cents, coalesce(_last.promo_balance_after_cents,0),
    'Recarga PIX', 'wallet_topup', _t.id, jsonb_build_object('auto_credit', true, 'provider', _t.provider), _t.environment, NULL, _note)
  ON CONFLICT (idempotency_key) DO NOTHING;
  PERFORM set_config('franco.ledger_origin', '', true);
  UPDATE public.wallet_topups SET status = 'confirmed', confirmed_at = now(), reviewed_at = now(),
    review_note = coalesce(_note, review_note) WHERE id = _t.id;
  RETURN 'credited';
END $$;

CREATE OR REPLACE FUNCTION private.confirm_wallet_topup(_topup_id uuid, _received_cents bigint, _provider_status text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _t public.wallet_topups%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.wallet_topups WHERE id = _topup_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF _t.status = 'confirmed' THEN RETURN true; END IF;
  IF _t.status = 'pending' THEN
    IF _received_cents < _t.amount_cents THEN
      UPDATE public.wallet_topups SET failure_reason = 'Valor recebido menor que o valor da recarga.' WHERE id = _t.id;
      RETURN false;
    END IF;
    UPDATE public.wallet_topups SET status = 'awaiting_review', provider_confirmed_at = now(), received_cents = _received_cents, failure_reason = NULL WHERE id = _t.id;
  ELSIF _t.status <> 'awaiting_review' THEN
    RETURN false;
  END IF;
  PERFORM private.credit_provider_topup(_t.id, 'Crédito automático: pagamento confirmado pelo banco (' || coalesce(_provider_status,'') || ')');
  RETURN true;
END $$;

-- Liberação imediata autorizada pela proprietária: recarga do Henrique (R$ 780,00, confirmada no Asaas).
DO $$
DECLARE _r text; _actor uuid;
BEGIN
  _r := private.credit_provider_topup('4348cf77-bfc4-47c2-bfd8-b80b0c229a71', 'Liberado por ordem da proprietária em 16/11 (pagamento confirmado no Asaas)');
  SELECT first_approver INTO _actor FROM public.wallet_topups WHERE id = '4348cf77-bfc4-47c2-bfd8-b80b0c229a71';
  IF _actor IS NOT NULL THEN
    INSERT INTO public.admin_audit_log(actor_user_id, action, entity_type, entity_id, reason, after_data)
    VALUES (_actor, 'wallet.topup.owner_release', 'wallet_topup', '4348cf77-bfc4-47c2-bfd8-b80b0c229a71',
      'Liberado por ordem da proprietária; trava de aprovação removida', jsonb_build_object('result', _r, 'amount', 78000));
  END IF;
END $$;