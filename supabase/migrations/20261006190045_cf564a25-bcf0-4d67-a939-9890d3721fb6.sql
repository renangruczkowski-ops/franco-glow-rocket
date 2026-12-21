ALTER TABLE public.wallet_credit_requests
  ADD COLUMN IF NOT EXISTS payment_reference text,
  ADD COLUMN IF NOT EXISTS code_sends int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_code_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS code_channel text,
  ADD COLUMN IF NOT EXISTS code_destination_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS wallet_credit_requests_payment_ref_uniq ON public.wallet_credit_requests (lower(btrim(payment_reference))) WHERE payment_reference IS NOT NULL AND status <> 'cancelled';

-- Vínculo inclui referência de pagamento, canal e destino: trocar qualquer dado invalida o código.
CREATE OR REPLACE FUNCTION private.wallet_credit_binding(r public.wallet_credit_requests)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','extensions' AS $$
  SELECT encode(extensions.digest(r.id::text||'|'||r.actor_id||'|'||r.target_user_id||'|'||r.amount_cents||'|'||r.environment||'|'||r.receipt_sha256||'|'||coalesce(r.payment_reference,'')||'|'||coalesce(r.code_channel,'')||'|'||coalesce(r.code_destination_hash,''), 'sha256'), 'hex')
$$;

DROP FUNCTION IF EXISTS public.wallet_credit_issue_code_service(uuid,uuid,text,int);
CREATE OR REPLACE FUNCTION public.wallet_credit_issue_code_service(p_request uuid, p_actor uuid, p_code_hash text, p_ttl_seconds int, p_channel text, p_destination_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private' AS $$
DECLARE r public.wallet_credit_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.wallet_credit_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.actor_id <> p_actor THEN RAISE EXCEPTION 'NOT_REQUEST_OWNER'; END IF;
  IF r.status NOT IN ('payment_verified','authorized') THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF p_channel NOT IN ('email','whatsapp') THEN RAISE EXCEPTION 'INVALID_CHANNEL'; END IF;
  IF p_code_hash !~ '^[0-9a-f]{64}$' OR p_destination_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'INVALID_CODE_HASH'; END IF;
  IF r.last_code_sent_at IS NOT NULL AND r.last_code_sent_at > now() - interval '60 seconds' THEN RAISE EXCEPTION 'RESEND_TOO_SOON'; END IF;
  IF r.code_sends >= 5 THEN RAISE EXCEPTION 'TOO_MANY_SENDS'; END IF;
  r.code_channel := p_channel; r.code_destination_hash := p_destination_hash;
  UPDATE public.wallet_credit_requests SET status='authorized', auth_code_hash=p_code_hash, code_channel=p_channel, code_destination_hash=p_destination_hash,
    auth_binding=private.wallet_credit_binding(r), auth_expires_at=now()+make_interval(secs=>LEAST(GREATEST(p_ttl_seconds,60),600)),
    auth_attempts=0, code_sends=code_sends+1, last_code_sent_at=now() WHERE id=r.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.wallet_credit_issue_code_service(uuid,uuid,text,int,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_credit_issue_code_service(uuid,uuid,text,int,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.wallet_credit_cancel_service(p_request uuid, p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.wallet_credit_requests SET status='cancelled', auth_code_hash=NULL WHERE id=p_request AND actor_id=p_actor AND status <> 'credited';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.wallet_credit_cancel_service(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_credit_cancel_service(uuid,uuid) TO service_role;

-- Comprovante repetido não bloqueia por cancelamento: troca a restrição total por parcial.
ALTER TABLE public.wallet_credit_requests DROP CONSTRAINT IF EXISTS wallet_credit_requests_receipt_sha256_key;
CREATE UNIQUE INDEX IF NOT EXISTS wallet_credit_requests_receipt_uniq ON public.wallet_credit_requests (receipt_sha256) WHERE status <> 'cancelled';