-- P2.5 Idempotência do histórico financeiro
-- 1) Limpa duplicados existentes de wallet.adjust (mantém o mais antigo por lançamento)
ALTER TABLE public.admin_audit_log DISABLE TRIGGER USER;
DELETE FROM public.admin_audit_log a
USING public.admin_audit_log b
WHERE a.action = 'wallet.adjust'
  AND b.action = 'wallet.adjust'
  AND a.entity_id = b.entity_id
  AND a.entity_id IS NOT NULL
  AND a.id > b.id;
ALTER TABLE public.admin_audit_log ENABLE TRIGGER USER;

-- 2) Um evento canônico por lançamento
CREATE UNIQUE INDEX IF NOT EXISTS admin_audit_log_wallet_adjust_unique
  ON public.admin_audit_log (entity_id)
  WHERE action = 'wallet.adjust';

-- 3) Função registra auditoria apenas quando o lançamento é realmente criado
CREATE OR REPLACE FUNCTION private.admin_adjust_wallet(
  _actor uuid, _target uuid, _real_delta bigint, _promo_delta bigint,
  _reason text, _idempotency_key text, _environment text DEFAULT 'production')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $fn$
DECLARE _last public.wallet_ledger%ROWTYPE; _new_real bigint; _new_promo bigint; _entry uuid; _existing uuid;
BEGIN
  IF NOT private.has_permission(_actor,'finance:write') AND NOT private.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF length(trim(coalesce(_reason,''))) < 8 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  IF _real_delta=0 AND _promo_delta=0 THEN RAISE EXCEPTION 'ZERO_ADJUSTMENT'; END IF;
  IF _environment NOT IN ('production','sandbox') THEN RAISE EXCEPTION 'INVALID_ENVIRONMENT'; END IF;

  SELECT id INTO _existing FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key;
  IF _existing IS NOT NULL THEN
    RETURN _existing; -- repetição da mesma solicitação: nenhum novo lançamento, nenhum novo evento
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_target::text||':'||_environment,0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id=_target AND environment=_environment ORDER BY created_at DESC,id DESC LIMIT 1;
  _new_real := coalesce(_last.real_balance_after_cents,0)+_real_delta;
  _new_promo := coalesce(_last.promo_balance_after_cents,0)+_promo_delta;
  IF _new_real<0 OR _new_promo<0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;

  INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,metadata,environment,actor_admin_id,adjustment_reason)
  VALUES(_target,_idempotency_key,'admin_adjustment',_real_delta,_promo_delta,_new_real,_new_promo,_reason,jsonb_build_object('sandbox',_environment='sandbox'),_environment,_actor,_reason)
  ON CONFLICT(idempotency_key) DO NOTHING
  RETURNING id INTO _entry;

  IF _entry IS NULL THEN
    SELECT id INTO _entry FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key;
    RETURN _entry;
  END IF;

  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,request_id,after_data)
  VALUES(_actor,'wallet.adjust','wallet_ledger',_entry::text,_reason,_idempotency_key,
         jsonb_build_object('target_user_id',_target,'real_delta',_real_delta,'promo_delta',_promo_delta,'environment',_environment,'outcome','success'))
  ON CONFLICT DO NOTHING;
  RETURN _entry;
END
$fn$;

-- ROLLBACK (manual):
-- DROP INDEX IF EXISTS public.admin_audit_log_wallet_adjust_unique;
-- (restaurar versão anterior de private.admin_adjust_wallet)
