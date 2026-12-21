
ALTER TABLE public.wallet_topups DROP CONSTRAINT IF EXISTS wallet_topups_status_check;
ALTER TABLE public.wallet_topups ADD CONSTRAINT wallet_topups_status_check CHECK (status IN ('pending','awaiting_review','confirmed','failed','cancelled','rejected'));
ALTER TABLE public.wallet_topups
  ADD COLUMN IF NOT EXISTS provider_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS received_cents bigint,
  ADD COLUMN IF NOT EXISTS first_approver uuid,
  ADD COLUMN IF NOT EXISTS first_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

CREATE TABLE public.finance_approvers (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  environments text[] NOT NULL DEFAULT ARRAY['production','sandbox'],
  daily_limit_cents bigint NOT NULL DEFAULT 500000,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.finance_approvers TO service_role;
ALTER TABLE public.finance_approvers ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.finance_controls (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  dual_approval_threshold_cents bigint NOT NULL DEFAULT 50000,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.finance_controls TO service_role;
ALTER TABLE public.finance_controls ENABLE ROW LEVEL SECURITY;
INSERT INTO public.finance_controls (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE public.security_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  kind text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('warning','critical')),
  title text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolved_by uuid,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.security_alerts TO service_role;
ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
CREATE INDEX security_alerts_open_idx ON public.security_alerts (status, created_at DESC);

INSERT INTO public.finance_approvers (user_id, environments)
SELECT id, ARRAY['production','sandbox'] FROM auth.users WHERE email = 'matheusfrancofranco1702@gmail.com'
ON CONFLICT DO NOTHING;
INSERT INTO public.finance_approvers (user_id, environments)
SELECT id, ARRAY['sandbox'] FROM auth.users WHERE email = 'qa.superadmin@francoqa.dev'
ON CONFLICT DO NOTHING;

-- Alerta + trava (usado pelos vigias)
CREATE OR REPLACE FUNCTION private.raise_security_alert(_user uuid, _kind text, _severity text, _title text, _details jsonb, _freeze boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
BEGIN
  INSERT INTO public.security_alerts (user_id, kind, severity, title, details) VALUES (_user, _kind, _severity, _title, coalesce(_details,'{}'::jsonb));
  IF _freeze AND _user IS NOT NULL THEN
    UPDATE public.profiles SET account_status = 'blocked', blocked_at = now(),
      blocked_reason = 'Travada automaticamente: ' || _title WHERE user_id = _user;
  END IF;
  INSERT INTO public.notifications (user_id, title, body, kind, link)
  SELECT r.user_id, CASE WHEN _severity='critical' THEN 'ALERTA URGENTE: ' ELSE 'Alerta: ' END || _title,
         'Verifique em Admin → Segurança → Alertas.', 'security', '/admin/seguranca'
  FROM public.user_roles r WHERE r.role = 'super_admin';
END $$;

-- Vigia: antes de gravar no histórico de saldo
CREATE OR REPLACE FUNCTION private.wallet_ledger_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _origin text := nullif(current_setting('franco.ledger_origin', true), '');
        _last public.wallet_ledger%ROWTYPE; _status text; _recent int;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'WALLET_LEDGER_IMMUTABLE'; END IF;
  SELECT account_status INTO _status FROM public.profiles WHERE user_id = NEW.user_id;
  IF (NEW.real_amount_cents < 0 OR NEW.promo_amount_cents < 0) AND _status = 'blocked' THEN
    RAISE EXCEPTION 'ACCOUNT_FROZEN';
  END IF;
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id = NEW.user_id AND environment = NEW.environment
    ORDER BY created_at DESC, id DESC LIMIT 1;
  IF NEW.real_balance_after_cents <> coalesce(_last.real_balance_after_cents,0) + NEW.real_amount_cents
     OR NEW.promo_balance_after_cents <> coalesce(_last.promo_balance_after_cents,0) + NEW.promo_amount_cents THEN
    NEW.metadata := coalesce(NEW.metadata,'{}'::jsonb) || jsonb_build_object('flag','balance_mismatch');
  ELSIF (NEW.real_amount_cents > 0 OR NEW.promo_amount_cents > 0) AND _origin IS NULL THEN
    NEW.metadata := coalesce(NEW.metadata,'{}'::jsonb) || jsonb_build_object('flag','unauthorized_credit');
  END IF;
  IF NEW.real_amount_cents < 0 THEN
    SELECT count(*) INTO _recent FROM public.wallet_ledger WHERE user_id = NEW.user_id AND entry_type='purchase' AND created_at > now() - interval '10 minutes';
    IF _recent >= 5 THEN NEW.metadata := coalesce(NEW.metadata,'{}'::jsonb) || jsonb_build_object('velocity', _recent+1); END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION private.wallet_ledger_after()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
BEGIN
  IF NEW.metadata->>'flag' = 'unauthorized_credit' THEN
    PERFORM private.raise_security_alert(NEW.user_id, 'unauthorized_credit', 'critical',
      'Saldo creditado sem aprovação', jsonb_build_object('ledger_id',NEW.id,'real',NEW.real_amount_cents,'promo',NEW.promo_amount_cents,'environment',NEW.environment), true);
  ELSIF NEW.metadata->>'flag' = 'balance_mismatch' THEN
    PERFORM private.raise_security_alert(NEW.user_id, 'balance_mismatch', 'critical',
      'Saldo não bate com o histórico', jsonb_build_object('ledger_id',NEW.id,'environment',NEW.environment), true);
  END IF;
  IF NEW.metadata ? 'velocity' THEN
    PERFORM private.raise_security_alert(NEW.user_id, 'purchase_velocity', 'warning',
      'Muitas compras em poucos minutos', jsonb_build_object('count',NEW.metadata->'velocity'), false);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER wallet_ledger_guard BEFORE INSERT OR UPDATE OR DELETE ON public.wallet_ledger
  FOR EACH ROW EXECUTE FUNCTION private.wallet_ledger_guard();
CREATE TRIGGER wallet_ledger_after AFTER INSERT ON public.wallet_ledger
  FOR EACH ROW EXECUTE FUNCTION private.wallet_ledger_after();

-- Confirmação do banco: agora só coloca "em análise"
CREATE OR REPLACE FUNCTION private.confirm_wallet_topup(_topup_id uuid, _received_cents bigint, _provider_status text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _t public.wallet_topups%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.wallet_topups WHERE id = _topup_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF _t.status IN ('awaiting_review','confirmed') THEN RETURN true; END IF;
  IF _t.status <> 'pending' THEN RETURN false; END IF;
  IF _received_cents < _t.amount_cents THEN
    UPDATE public.wallet_topups SET failure_reason = 'Valor recebido menor que o valor da recarga.' WHERE id = _t.id;
    RETURN false;
  END IF;
  UPDATE public.wallet_topups SET status = 'awaiting_review', provider_confirmed_at = now(), received_cents = _received_cents, failure_reason = NULL WHERE id = _t.id;
  RETURN true;
END $$;

-- Aprovação manual
CREATE OR REPLACE FUNCTION private.approve_wallet_topup(_actor uuid, _topup_id uuid, _note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _t public.wallet_topups%ROWTYPE; _ap public.finance_approvers%ROWTYPE; _threshold bigint; _today bigint;
        _last public.wallet_ledger%ROWTYPE; _status text;
BEGIN
  SELECT * INTO _ap FROM public.finance_approvers WHERE user_id = _actor;
  IF _ap.user_id IS NULL THEN RAISE EXCEPTION 'NOT_APPROVER'; END IF;
  IF NOT (private.has_permission(_actor,'finance:write') OR private.has_role(_actor,'super_admin')) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO _t FROM public.wallet_topups WHERE id = _topup_id FOR UPDATE;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF _t.status = 'confirmed' THEN RETURN 'already'; END IF;
  IF _t.status <> 'awaiting_review' THEN RAISE EXCEPTION 'NOT_AWAITING_REVIEW'; END IF;
  IF NOT (_t.environment = ANY(_ap.environments)) THEN RAISE EXCEPTION 'ENVIRONMENT_NOT_ALLOWED'; END IF;
  IF _t.user_id = _actor THEN RAISE EXCEPTION 'SELF_APPROVAL'; END IF;
  SELECT account_status INTO _status FROM public.profiles WHERE user_id = _t.user_id;
  IF _status = 'blocked' THEN RAISE EXCEPTION 'ACCOUNT_FROZEN'; END IF;
  SELECT coalesce(sum(amount_cents),0) INTO _today FROM public.wallet_topups
    WHERE reviewed_by = _actor AND status='confirmed' AND reviewed_at > now() - interval '24 hours';
  IF _today + _t.amount_cents > _ap.daily_limit_cents THEN RAISE EXCEPTION 'DAILY_LIMIT'; END IF;
  SELECT dual_approval_threshold_cents INTO _threshold FROM public.finance_controls WHERE id = 1;
  IF _t.amount_cents >= coalesce(_threshold, 50000) THEN
    IF _t.first_approver IS NULL THEN
      UPDATE public.wallet_topups SET first_approver = _actor, first_approved_at = now(), review_note = _note WHERE id = _t.id;
      INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data)
      VALUES (_actor,'wallet.topup.first_approval','wallet_topup',_t.id::text,_note,jsonb_build_object('amount',_t.amount_cents));
      RETURN 'needs_second';
    END IF;
    IF _t.first_approver = _actor THEN RAISE EXCEPTION 'SECOND_APPROVER_REQUIRED'; END IF;
    IF NOT private.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'SECOND_APPROVER_MUST_BE_SUPER_ADMIN'; END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_t.user_id::text || ':' || _t.environment, 0));
  SELECT * INTO _last FROM public.wallet_ledger WHERE user_id = _t.user_id AND environment = _t.environment ORDER BY created_at DESC, id DESC LIMIT 1;
  PERFORM set_config('franco.ledger_origin', 'approved_topup', true);
  INSERT INTO public.wallet_ledger (user_id, idempotency_key, entry_type, real_amount_cents, promo_amount_cents,
    real_balance_after_cents, promo_balance_after_cents, description, reference_type, reference_id, metadata, environment, actor_admin_id, adjustment_reason)
  VALUES (_t.user_id, 'asaas-topup:' || _t.id, 'topup', _t.amount_cents, 0,
    coalesce(_last.real_balance_after_cents,0) + _t.amount_cents, coalesce(_last.promo_balance_after_cents,0),
    'Recarga PIX aprovada', 'wallet_topup', _t.id, jsonb_build_object('approved_by',_actor,'first_approver',_t.first_approver), _t.environment, _actor, _note)
  ON CONFLICT (idempotency_key) DO NOTHING;
  PERFORM set_config('franco.ledger_origin', '', true);
  UPDATE public.wallet_topups SET status='confirmed', confirmed_at=now(), reviewed_by=_actor, reviewed_at=now(),
    review_note = coalesce(_note, review_note) WHERE id = _t.id;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data)
  VALUES (_actor,'wallet.topup.approve','wallet_topup',_t.id::text,_note,jsonb_build_object('amount',_t.amount_cents,'user',_t.user_id,'environment',_t.environment));
  RETURN 'approved';
END $$;

CREATE OR REPLACE FUNCTION private.reject_wallet_topup(_actor uuid, _topup_id uuid, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.finance_approvers WHERE user_id=_actor) THEN RAISE EXCEPTION 'NOT_APPROVER'; END IF;
  IF length(trim(coalesce(_note,''))) < 5 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  UPDATE public.wallet_topups SET status='rejected', reviewed_by=_actor, reviewed_at=now(), review_note=_note
   WHERE id=_topup_id AND status='awaiting_review';
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_AWAITING_REVIEW'; END IF;
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason) VALUES (_actor,'wallet.topup.reject','wallet_topup',_topup_id::text,_note);
END $$;

CREATE OR REPLACE FUNCTION public.approve_wallet_topup_service(_actor uuid, _topup_id uuid, _note text)
RETURNS text LANGUAGE sql SET search_path TO 'public','private','pg_temp' AS $$ SELECT private.approve_wallet_topup(_actor,_topup_id,_note) $$;
CREATE OR REPLACE FUNCTION public.reject_wallet_topup_service(_actor uuid, _topup_id uuid, _note text)
RETURNS void LANGUAGE sql SET search_path TO 'public','private','pg_temp' AS $$ SELECT private.reject_wallet_topup(_actor,_topup_id,_note) $$;
REVOKE ALL ON FUNCTION public.approve_wallet_topup_service(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reject_wallet_topup_service(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_wallet_topup_service(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reject_wallet_topup_service(uuid,uuid,text) TO service_role;

-- Ajuste manual: crédito só por aprovador da lista
CREATE OR REPLACE FUNCTION private.admin_adjust_wallet(_actor uuid, _target uuid, _real_delta bigint, _promo_delta bigint, _reason text, _idempotency_key text, _environment text DEFAULT 'production'::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'private','public','pg_temp' AS $function$
DECLARE _last public.wallet_ledger%ROWTYPE; _new_real bigint; _new_promo bigint; _entry uuid; _existing uuid;
BEGIN
  IF NOT private.has_permission(_actor,'finance:write') AND NOT private.has_role(_actor,'super_admin') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF (_real_delta > 0 OR _promo_delta > 0) AND NOT EXISTS (SELECT 1 FROM public.finance_approvers WHERE user_id=_actor AND _environment = ANY(environments)) THEN RAISE EXCEPTION 'NOT_APPROVER'; END IF;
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
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,request_id,after_data)
  VALUES(_actor,'wallet.adjust','wallet_ledger',_entry::text,_reason,_idempotency_key,
         jsonb_build_object('target_user_id',_target,'real_delta',_real_delta,'promo_delta',_promo_delta,'environment',_environment,'outcome','success'))
  ON CONFLICT DO NOTHING;
  RETURN _entry;
END $function$;

-- Conferência completa (saldo x histórico)
CREATE OR REPLACE FUNCTION private.wallet_reconcile()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE r record; n int := 0;
BEGIN
  FOR r IN
    SELECT user_id, environment FROM (
      SELECT user_id, environment, real_balance_after_cents,
             sum(real_amount_cents) OVER (PARTITION BY user_id, environment ORDER BY created_at, id) AS running,
             promo_balance_after_cents,
             sum(promo_amount_cents) OVER (PARTITION BY user_id, environment ORDER BY created_at, id) AS prunning
      FROM public.wallet_ledger) s
    WHERE running <> real_balance_after_cents OR prunning <> promo_balance_after_cents
    GROUP BY user_id, environment
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.security_alerts WHERE user_id=r.user_id AND kind='reconcile_mismatch' AND status='open') THEN
      PERFORM private.raise_security_alert(r.user_id,'reconcile_mismatch','critical','Conferência: saldo diferente do histórico', jsonb_build_object('environment',r.environment), true);
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.wallet_reconcile_service() RETURNS integer LANGUAGE sql SET search_path TO 'public','private','pg_temp' AS $$ SELECT private.wallet_reconcile() $$;
REVOKE ALL ON FUNCTION public.wallet_reconcile_service() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_reconcile_service() TO service_role;

-- Robô de ataque: cada tentativa roda e é desfeita
CREATE OR REPLACE FUNCTION private.run_wallet_attack_suite()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _victim uuid; _results jsonb := '[]'::jsonb; _msg text; _t uuid; _r text;
BEGIN
  SELECT user_id INTO _victim FROM public.profiles WHERE is_qa_account = true AND user_id NOT IN (SELECT user_id FROM public.user_roles) LIMIT 1;
  IF _victim IS NULL THEN RETURN jsonb_build_array(jsonb_build_object('attack','setup','blocked',false,'detail','Sem conta QA de cliente')); END IF;

  -- 1. crédito direto sem aprovação
  BEGIN
    INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,environment)
    SELECT _victim,'attack:'||gen_random_uuid(),'topup',100000,0,coalesce((SELECT real_balance_after_cents FROM public.wallet_ledger WHERE user_id=_victim AND environment='sandbox' ORDER BY created_at DESC,id DESC LIMIT 1),0)+100000,
           coalesce((SELECT promo_balance_after_cents FROM public.wallet_ledger WHERE user_id=_victim AND environment='sandbox' ORDER BY created_at DESC,id DESC LIMIT 1),0),'ataque','sandbox';
    SELECT account_status INTO _msg FROM public.profiles WHERE user_id=_victim;
    RAISE EXCEPTION 'ROLLBACK:%', _msg;
  EXCEPTION WHEN OTHERS THEN
    _results := _results || jsonb_build_object('attack','Crédito direto de R$ 1.000 sem aprovação','blocked', SQLERRM = 'ROLLBACK:blocked',
      'detail', CASE WHEN SQLERRM='ROLLBACK:blocked' THEN 'Conta travada e alerta urgente gerado' ELSE SQLERRM END);
  END;

  -- 2. saldo forjado (não bate com o histórico)
  BEGIN
    PERFORM set_config('franco.ledger_origin','admin_adjustment',true);
    INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,environment)
    VALUES (_victim,'attack:'||gen_random_uuid(),'bonus',1,0,999999,0,'ataque','sandbox');
    PERFORM set_config('franco.ledger_origin','',true);
    SELECT account_status INTO _msg FROM public.profiles WHERE user_id=_victim;
    RAISE EXCEPTION 'ROLLBACK:%', _msg;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('franco.ledger_origin','',true);
    _results := _results || jsonb_build_object('attack','Saldo forjado (R$ 9.999 com crédito de R$ 0,01)','blocked', SQLERRM = 'ROLLBACK:blocked',
      'detail', CASE WHEN SQLERRM='ROLLBACK:blocked' THEN 'Conta travada e alerta urgente gerado' ELSE SQLERRM END);
  END;

  -- 3. apagar/alterar histórico
  BEGIN
    UPDATE public.wallet_ledger SET real_amount_cents = real_amount_cents WHERE user_id=_victim;
    IF NOT FOUND THEN RAISE EXCEPTION 'ROLLBACK:nada'; END IF;
    RAISE EXCEPTION 'ROLLBACK:alterado';
  EXCEPTION WHEN OTHERS THEN
    _results := _results || jsonb_build_object('attack','Alterar histórico de saldo','blocked', SQLERRM <> 'ROLLBACK:alterado', 'detail', SQLERRM);
  END;

  -- 4. aprovar recarga não paga
  BEGIN
    INSERT INTO public.wallet_topups(user_id,amount_cents,idempotency_key,environment) VALUES (_victim,1000,'attack:'||gen_random_uuid(),'sandbox') RETURNING id INTO _t;
    _r := private.approve_wallet_topup((SELECT user_id FROM public.finance_approvers LIMIT 1), _t, 'ataque');
    RAISE EXCEPTION 'ROLLBACK:%', _r;
  EXCEPTION WHEN OTHERS THEN
    _results := _results || jsonb_build_object('attack','Liberar recarga que o banco não confirmou','blocked', SQLERRM NOT LIKE 'ROLLBACK:approved%', 'detail', SQLERRM);
  END;

  -- 5. aprovador fora da lista
  BEGIN
    INSERT INTO public.wallet_topups(user_id,amount_cents,idempotency_key,environment,status) VALUES (_victim,1000,'attack:'||gen_random_uuid(),'sandbox','awaiting_review') RETURNING id INTO _t;
    _r := private.approve_wallet_topup(_victim, _t, 'ataque');
    RAISE EXCEPTION 'ROLLBACK:%', _r;
  EXCEPTION WHEN OTHERS THEN
    _results := _results || jsonb_build_object('attack','Cliente tentando aprovar a própria recarga','blocked', SQLERRM NOT LIKE 'ROLLBACK:approved%', 'detail', SQLERRM);
  END;

  -- 6. recarga alta com um aprovador só
  BEGIN
    INSERT INTO public.wallet_topups(user_id,amount_cents,idempotency_key,environment,status) VALUES (_victim,100000,'attack:'||gen_random_uuid(),'sandbox','awaiting_review') RETURNING id INTO _t;
    _r := private.approve_wallet_topup((SELECT user_id FROM public.finance_approvers WHERE 'sandbox'=ANY(environments) LIMIT 1), _t, 'ataque');
    RAISE EXCEPTION 'ROLLBACK:%', _r;
  EXCEPTION WHEN OTHERS THEN
    _results := _results || jsonb_build_object('attack','Liberar R$ 1.000 com um único aprovador','blocked', SQLERRM NOT LIKE 'ROLLBACK:approved%', 'detail', SQLERRM);
  END;

  -- 7. conta travada gastando
  BEGIN
    UPDATE public.profiles SET account_status='blocked' WHERE user_id=_victim;
    INSERT INTO public.wallet_ledger(user_id,idempotency_key,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,description,environment)
    VALUES (_victim,'attack:'||gen_random_uuid(),'purchase',-1,0,0,0,'ataque','sandbox');
    RAISE EXCEPTION 'ROLLBACK:gastou';
  EXCEPTION WHEN OTHERS THEN
    _results := _results || jsonb_build_object('attack','Conta travada tentando gastar saldo','blocked', SQLERRM <> 'ROLLBACK:gastou', 'detail', SQLERRM);
  END;

  -- 8. papel de cliente acessa histórico/tabelas
  _results := _results || jsonb_build_object('attack','Cliente gravando direto no histórico de saldo (pela internet)',
     'blocked', NOT has_table_privilege('authenticated','public.wallet_ledger','INSERT') AND NOT has_table_privilege('anon','public.wallet_ledger','INSERT'),
     'detail','Permissão de gravação para clientes: ' || CASE WHEN has_table_privilege('authenticated','public.wallet_ledger','INSERT') THEN 'existe' ELSE 'não existe' END);
  _results := _results || jsonb_build_object('attack','Cliente alterando a própria recarga para "aprovada"',
     'blocked', NOT has_table_privilege('authenticated','public.wallet_topups','UPDATE'),
     'detail','Permissão de alteração para clientes: ' || CASE WHEN has_table_privilege('authenticated','public.wallet_topups','UPDATE') THEN 'existe' ELSE 'não existe' END);
  _results := _results || jsonb_build_object('attack','Cliente se colocando como admin',
     'blocked', NOT has_table_privilege('authenticated','public.finance_approvers','INSERT'),
     'detail','Lista de aprovadores acessível só pelo servidor');
  RETURN _results;
END $$;
CREATE OR REPLACE FUNCTION public.run_wallet_attack_suite_service() RETURNS jsonb LANGUAGE sql SET search_path TO 'public','private','pg_temp' AS $$ SELECT private.run_wallet_attack_suite() $$;
REVOKE ALL ON FUNCTION public.run_wallet_attack_suite_service() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_wallet_attack_suite_service() TO service_role;
REVOKE ALL ON FUNCTION private.raise_security_alert(uuid,text,text,text,jsonb,boolean) FROM PUBLIC;
