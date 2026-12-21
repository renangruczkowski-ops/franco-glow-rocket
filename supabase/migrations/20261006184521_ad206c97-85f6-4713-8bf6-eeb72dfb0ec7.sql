CREATE TABLE public.wallet_credit_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  target_user_id uuid NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000),
  environment text NOT NULL DEFAULT 'production' CHECK (environment = 'production'),
  reason text NOT NULL CHECK (length(btrim(reason)) >= 8),
  receipt_path text NOT NULL,
  receipt_sha256 text NOT NULL CHECK (receipt_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'awaiting_verification' CHECK (status IN ('awaiting_verification','payment_verified','authorized','credited','cancelled')),
  payment_verified_at timestamptz,
  payment_verified_note text,
  auth_code_hash text,
  auth_binding text,
  auth_expires_at timestamptz,
  auth_attempts int NOT NULL DEFAULT 0,
  auth_used_at timestamptz,
  ledger_entry_id uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (receipt_sha256)
);
GRANT ALL ON public.wallet_credit_requests TO service_role;
REVOKE ALL ON public.wallet_credit_requests FROM anon, authenticated;
ALTER TABLE public.wallet_credit_requests ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER wallet_credit_requests_set_updated_at BEFORE UPDATE ON public.wallet_credit_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Vínculo da autorização: admin + cliente + valor + ambiente + comprovante + solicitação.
CREATE OR REPLACE FUNCTION private.wallet_credit_binding(r public.wallet_credit_requests)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','extensions' AS $$
  SELECT encode(extensions.digest(r.id::text||'|'||r.actor_id||'|'||r.target_user_id||'|'||r.amount_cents||'|'||r.environment||'|'||r.receipt_sha256, 'sha256'), 'hex')
$$;

CREATE OR REPLACE FUNCTION public.wallet_credit_verify_payment_service(p_request uuid, p_actor uuid, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private' AS $$
DECLARE r public.wallet_credit_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.wallet_credit_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.actor_id <> p_actor THEN RAISE EXCEPTION 'NOT_REQUEST_OWNER'; END IF;
  IF r.status <> 'awaiting_verification' THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF length(btrim(coalesce(p_note,''))) < 8 THEN RAISE EXCEPTION 'NOTE_REQUIRED'; END IF;
  UPDATE public.wallet_credit_requests SET status='payment_verified', payment_verified_at=now(), payment_verified_note=p_note WHERE id=r.id;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data)
  VALUES(p_actor,'wallet.credit_request.payment_verified','wallet_credit_request',r.id::text,p_note,jsonb_build_object('target_user_id',r.target_user_id,'amount_cents',r.amount_cents));
END $$;

-- Só é chamada pelo servidor depois de enviar o código pelo canal verificado do admin.
CREATE OR REPLACE FUNCTION public.wallet_credit_issue_code_service(p_request uuid, p_actor uuid, p_code_hash text, p_ttl_seconds int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private' AS $$
DECLARE r public.wallet_credit_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.wallet_credit_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.actor_id <> p_actor THEN RAISE EXCEPTION 'NOT_REQUEST_OWNER'; END IF;
  IF r.status NOT IN ('payment_verified','authorized') THEN RAISE EXCEPTION 'INVALID_STATE'; END IF;
  IF p_code_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'INVALID_CODE_HASH'; END IF;
  UPDATE public.wallet_credit_requests SET status='authorized', auth_code_hash=p_code_hash, auth_binding=private.wallet_credit_binding(r),
    auth_expires_at=now()+make_interval(secs=>LEAST(GREATEST(p_ttl_seconds,60),600)), auth_attempts=0 WHERE id=r.id;
END $$;

-- Crédito atômico: consome a autorização e lança uma única vez.
CREATE OR REPLACE FUNCTION public.wallet_credit_execute_service(p_request uuid, p_actor uuid, p_code_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE r public.wallet_credit_requests%ROWTYPE; entry uuid;
BEGIN
  SELECT * INTO r FROM public.wallet_credit_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF r.status = 'credited' THEN RAISE EXCEPTION 'ALREADY_CREDITED'; END IF;
  IF r.actor_id <> p_actor THEN RAISE EXCEPTION 'NOT_REQUEST_OWNER'; END IF;
  IF r.status <> 'authorized' OR r.auth_used_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_AUTHORIZED'; END IF;
  IF r.auth_expires_at < now() THEN RAISE EXCEPTION 'CODE_EXPIRED'; END IF;
  IF r.auth_attempts >= 5 THEN RAISE EXCEPTION 'TOO_MANY_ATTEMPTS'; END IF;
  IF r.auth_binding IS DISTINCT FROM private.wallet_credit_binding(r) THEN RAISE EXCEPTION 'BINDING_MISMATCH'; END IF;
  IF r.auth_code_hash IS DISTINCT FROM p_code_hash THEN
    UPDATE public.wallet_credit_requests SET auth_attempts = auth_attempts + 1 WHERE id = r.id;
    RETURN NULL; -- código inválido (tentativa contabilizada)
  END IF;
  -- Trava final: crédito real desligado até o canal de código ser integrado e testado.
  IF coalesce((SELECT value::text FROM public.site_settings WHERE key='wallet.real_credit_enabled'),'false') <> 'true' THEN
    RAISE EXCEPTION 'REAL_CREDIT_DISABLED';
  END IF;
  entry := private.admin_adjust_wallet(p_actor, r.target_user_id, r.amount_cents, 0, r.reason, 'credit-request:'||r.id, 'production');
  UPDATE public.wallet_credit_requests SET status='credited', auth_used_at=now(), auth_code_hash=NULL, ledger_entry_id=entry WHERE id=r.id;
  RETURN entry;
END $$;

REVOKE EXECUTE ON FUNCTION public.wallet_credit_verify_payment_service(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_credit_issue_code_service(uuid,uuid,text,int) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.wallet_credit_execute_service(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_credit_verify_payment_service(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_credit_issue_code_service(uuid,uuid,text,int) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_credit_execute_service(uuid,uuid,text) TO service_role;