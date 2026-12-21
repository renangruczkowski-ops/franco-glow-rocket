CREATE OR REPLACE FUNCTION private.admin_adjust_wallet(_actor uuid, _target uuid, _real_delta bigint, _promo_delta bigint, _reason text, _idempotency_key text, _environment text DEFAULT 'production'::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'private', 'public', 'pg_temp'
AS $function$
DECLARE _last public.wallet_ledger%ROWTYPE; _new_real bigint; _new_promo bigint; _entry uuid; _existing uuid; _is_super boolean;
BEGIN
  _is_super := private.has_role(_actor,'super_admin');
  IF NOT private.has_permission(_actor,'finance:write') AND NOT _is_super THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF (_real_delta > 0 OR _promo_delta > 0) AND NOT _is_super AND NOT EXISTS (SELECT 1 FROM public.finance_approvers WHERE user_id=_actor AND _environment = ANY(environments)) THEN RAISE EXCEPTION 'NOT_APPROVER'; END IF;
  IF length(trim(coalesce(_reason,''))) < 8 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  IF _real_delta=0 AND _promo_delta=0 THEN RAISE EXCEPTION 'ZERO_ADJUSTMENT'; END IF;
  IF _environment NOT IN ('production','sandbox') THEN RAISE EXCEPTION 'INVALID_ENVIRONMENT'; END IF;
  SELECT id INTO _existing FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_target::text||':'||_environment,0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id=_target AND environment=_environment ORDER BY created_at DESC,id DESC LIMIT 1;
  _new_real := coalesce(_last.real_balance_after_cents,0)+_real_delta;
  _new_promo := coalesce(_last.promo_balance_after_cents,0)+_promo_delta;
  IF _new_real<0 OR _new_promo<0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;
  PERFORM set_config('franco.ledger_origin','admin_adjustment',true);
  INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,metadata,environment,actor_admin_id,adjustment_reason)
  VALUES(_target,_idempotency_key,'admin_adjustment',_real_delta,_promo_delta,_new_real,_new_promo,_reason,jsonb_build_object('sandbox',_environment='sandbox'),_environment,_actor,_reason)
  ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO _entry;
  PERFORM set_config('franco.ledger_origin','',true);
  IF _entry IS NULL THEN SELECT id INTO _entry FROM public.wallet_ledger WHERE idempotency_key = _idempotency_key; RETURN _entry; END IF;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,request_id,before_data,after_data)
  VALUES(_actor,'wallet.adjust','wallet_ledger',_entry::text,_reason,_idempotency_key,
         jsonb_build_object('real_balance_cents',coalesce(_last.real_balance_after_cents,0),'promo_balance_cents',coalesce(_last.promo_balance_after_cents,0),'environment',_environment),
         jsonb_build_object('target_user_id',_target,'real_delta',_real_delta,'promo_delta',_promo_delta,'environment',_environment,
           'kind',CASE WHEN _real_delta+_promo_delta>0 THEN 'credit' ELSE 'debit' END,
           'real_balance_cents',_new_real,'promo_balance_cents',_new_promo,'outcome','success'))
  ON CONFLICT DO NOTHING;
  RETURN _entry;
END $function$;

INSERT INTO public.site_settings (key, value, label) VALUES ('security.wallet_adjust_require_2fa', 'false'::jsonb, 'Exigir 2FA para alterações manuais de saldo') ON CONFLICT (key) DO NOTHING;