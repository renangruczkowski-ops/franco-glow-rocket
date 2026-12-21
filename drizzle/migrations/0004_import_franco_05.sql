
-- >>> source: 20261002071928_64cb38d7-9281-4fd7-82d3-6230e410ed7f.sql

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
;

-- >>> source: 20261002072242_1386b20c-8b35-4460-919f-8f53b3f04b2b.sql
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.wallet_ledger, public.wallet_topups FROM anon, authenticated;
REVOKE ALL ON public.finance_approvers, public.finance_controls, public.security_alerts FROM anon, authenticated;
;

-- >>> source: 20261002195646_47ecfaae-e5fe-41d8-afd3-a95aa98d50dd.sql
ALTER TABLE public.bm_stock
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS asset_type text NOT NULL DEFAULT 'meta_ads',
  ADD COLUMN IF NOT EXISTS year integer,
  ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tier smallint,
  ADD COLUMN IF NOT EXISTS promo_price_cents bigint,
  ADD COLUMN IF NOT EXISTS promo_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS offer_of_day boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$ BEGIN
  ALTER TABLE public.bm_stock ADD CONSTRAINT bm_stock_asset_type_chk CHECK (asset_type IN ('meta_ads','google_ads','bm_disparo','perfis','paginas','proxys','tiktok_ads','shopify_payments'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.bm_stock ADD CONSTRAINT bm_stock_status_chk CHECK (status IN ('draft','published','sold'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.bm_stock ADD CONSTRAINT bm_stock_tier_chk CHECK (tier IS NULL OR tier BETWEEN 1 AND 5);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.bm_stock ADD CONSTRAINT bm_stock_promo_chk CHECK (promo_price_cents IS NULL OR promo_price_cents >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

UPDATE public.bm_stock SET
  asset_type = CASE WHEN category = 'GOOGLE ADS' THEN 'google_ads' WHEN category = 'BM API DO WHATSAPP' THEN 'bm_disparo' ELSE 'meta_ads' END,
  status = CASE WHEN category = 'VENDIDOS' THEN 'sold' ELSE 'published' END
WHERE slug IS NULL;

UPDATE public.bm_stock SET slug =
  trim(both '-' from left(regexp_replace(lower(translate(title,'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),'[^a-z0-9]+','-','g'),60))
  || '-' || left(replace(id::text,'-',''),6)
WHERE slug IS NULL;

ALTER TABLE public.bm_stock ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bm_stock_slug_key ON public.bm_stock(slug);

DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='bm_stock' AND cmd='SELECT' LOOP
    EXECUTE format('DROP POLICY %I ON public.bm_stock', p.policyname);
  END LOOP;
END $$;
CREATE POLICY "Public reads visible non-draft BMs" ON public.bm_stock FOR SELECT TO anon, authenticated
  USING (visible AND status <> 'draft');

/* rollback:
ALTER TABLE public.bm_stock DROP COLUMN slug, DROP COLUMN asset_type, DROP COLUMN year, DROP COLUMN verified, DROP COLUMN tier,
  DROP COLUMN promo_price_cents, DROP COLUMN promo_ends_at, DROP COLUMN offer_of_day, DROP COLUMN status, DROP COLUMN details;
*/
;

-- >>> source: 20261002204258_47eb11af-e49d-4145-9ea3-ba8f100ec5c2.sql
DO $$ BEGIN CREATE TYPE public.bm_sale_mode AS ENUM ('ready_delivery','whatsapp_only'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE public.bm_stock ADD COLUMN IF NOT EXISTS sale_mode public.bm_sale_mode;
UPDATE public.bm_stock SET sale_mode = 'whatsapp_only' WHERE sale_mode IS NULL;
ALTER TABLE public.bm_stock ALTER COLUMN sale_mode SET NOT NULL;
;

-- >>> source: 20261003050640_ec928fa9-08d7-4f04-8998-68738ecede5b.sql
CREATE OR REPLACE FUNCTION private.pix_create_test_order(_actor uuid, _target uuid, _product_id bigint, _idempotency_key text, _provider text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _p public.products%ROWTYPE; _order uuid;
BEGIN
  IF NOT private.has_admin_access(_actor) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT id INTO _order FROM public.orders WHERE idempotency_key=_idempotency_key AND environment='sandbox';
  IF _order IS NOT NULL THEN RETURN _order; END IF;
  SELECT * INTO _p FROM public.products WHERE id=_product_id AND active AND archived_at IS NULL AND delivery_type='digital_stock' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  IF _p.name NOT LIKE '[TESTE]%' THEN RAISE EXCEPTION 'ONLY_TEST_PRODUCTS'; END IF;
  INSERT INTO public.orders(user_id,status,payment_status,subtotal_cents,total_cents,loyalty_eligible_cents,payment_method,environment,idempotency_key,benefit_snapshot)
  VALUES(_target,'awaiting_payment','pending',_p.price_cents,_p.price_cents,0,'pix','sandbox',_idempotency_key,jsonb_build_object('sandbox',true,'provider',_provider))
  RETURNING id INTO _order;
  INSERT INTO public.order_items(order_id,product_id,product_name,product_description,quantity,unit_price_cents,total_cents,eligibility_group)
  VALUES(_order,_p.id,_p.name,_p.description,1,_p.price_cents,_p.price_cents,_p.eligibility_group);
  PERFORM public.reserve_inventory_items_service(_p.id::integer,1,_order,60);
  INSERT INTO public.order_events(order_id,event_type,to_status,description) VALUES(_order,'created','awaiting_payment','Pedido de teste PIX ('||_provider||', sandbox).');
  INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,reason,after_data)
  VALUES(_actor,'pix.test_order.create','order',_order::text,'Teste PIX sandbox',jsonb_build_object('target',_target,'product',_product_id,'provider',_provider));
  RETURN _order;
END $$;

CREATE OR REPLACE FUNCTION private.pix_confirm_order(_order_id uuid, _reference text, _received_cents bigint, _provider_status text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _o public.orders%ROWTYPE; _a public.payment_attempts%ROWTYPE; _item record;
BEGIN
  SELECT * INTO _o FROM public.orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  SELECT * INTO _a FROM public.payment_attempts WHERE order_id=_order_id AND external_reference=_reference FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ATTEMPT_NOT_FOUND'; END IF;
  IF _a.status='confirmed' THEN RETURN 'already_confirmed'; END IF;
  IF _received_cents < _a.amount_cents THEN
    UPDATE public.payment_attempts SET failure_reason='Valor recebido menor que o cobrado — revisão manual.' WHERE id=_a.id;
    RETURN 'amount_mismatch';
  END IF;
  UPDATE public.payment_attempts SET status='confirmed', failure_reason=NULL WHERE id=_a.id;
  IF _o.status <> 'awaiting_payment' THEN RETURN 'order_not_awaiting'; END IF;
  UPDATE public.orders SET status='paid', payment_status='confirmed', paid_at=now() WHERE id=_order_id;
  INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description)
  VALUES(_order_id,'payment_confirmed','awaiting_payment','paid','PIX confirmado ('||_provider_status||').');
  FOR _item IN SELECT oi.id FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=_order_id AND p.delivery_type='digital_stock' LOOP
    PERFORM public.deliver_inventory_item_service(_item.id, _o.environment);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' WHERE oi.order_id=_order_id AND d.id IS NULL) THEN
    UPDATE public.orders SET status='delivered' WHERE id=_order_id;
    INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'delivered','paid','delivered','Entrega automática concluída.');
    RETURN 'delivered';
  END IF;
  RETURN 'paid';
END $$;

CREATE OR REPLACE FUNCTION public.pix_create_test_order_service(_actor uuid,_target uuid,_product_id bigint,_idempotency_key text,_provider text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public,private,pg_temp AS $$ SELECT private.pix_create_test_order(_actor,_target,_product_id,_idempotency_key,_provider) $$;
CREATE OR REPLACE FUNCTION public.pix_confirm_order_service(_order_id uuid,_reference text,_received_cents bigint,_provider_status text)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=public,private,pg_temp AS $$ SELECT private.pix_confirm_order(_order_id,_reference,_received_cents,_provider_status) $$;

REVOKE ALL ON FUNCTION private.pix_create_test_order(uuid,uuid,bigint,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.pix_confirm_order(uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pix_create_test_order_service(uuid,uuid,bigint,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pix_confirm_order_service(uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.pix_create_test_order(uuid,uuid,bigint,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION private.pix_confirm_order(uuid,text,bigint,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pix_create_test_order_service(uuid,uuid,bigint,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pix_confirm_order_service(uuid,text,bigint,text) TO service_role;
;

-- >>> source: 20261003064642_b37e966b-1e56-45bc-abdf-971e78482983.sql
ALTER TABLE public.proxy_connection_tests ADD COLUMN IF NOT EXISTS protocol text, ADD COLUMN IF NOT EXISTS error_code text;
CREATE INDEX IF NOT EXISTS proxy_connection_tests_owner_recent ON public.proxy_connection_tests (owner_id, created_at DESC);
;

-- >>> source: 20261003080259_7a6e1eb4-d816-4da4-930c-56f54387a06c.sql
CREATE OR REPLACE FUNCTION private.qa_customer_test_order(_user uuid, _product_id bigint, _idempotency_key text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','private','pg_temp' AS $$
DECLARE _p public.products%ROWTYPE; _order uuid;
BEGIN
  SELECT id INTO _order FROM public.orders WHERE idempotency_key=_idempotency_key AND environment='sandbox' AND user_id=_user;
  IF _order IS NOT NULL THEN RETURN _order; END IF;
  SELECT * INTO _p FROM public.products WHERE id=_product_id AND active AND visible AND archived_at IS NULL AND delivery_type='digital_stock' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  IF _p.name NOT LIKE '[TESTE]%' THEN RAISE EXCEPTION 'ONLY_TEST_PRODUCTS'; END IF;
  INSERT INTO public.orders(user_id,status,payment_status,subtotal_cents,total_cents,loyalty_eligible_cents,payment_method,environment,idempotency_key,benefit_snapshot)
  VALUES(_user,'awaiting_payment','pending',_p.price_cents,_p.price_cents,0,'pix','sandbox',_idempotency_key,jsonb_build_object('sandbox',true,'provider','qa'))
  RETURNING id INTO _order;
  INSERT INTO public.order_items(order_id,product_id,product_name,product_description,quantity,unit_price_cents,total_cents,eligibility_group)
  VALUES(_order,_p.id,_p.name,_p.description,1,_p.price_cents,_p.price_cents,_p.eligibility_group);
  PERFORM public.reserve_inventory_items_service(_p.id::integer,1,_order,60);
  INSERT INTO public.order_events(order_id,event_type,to_status,description) VALUES(_order,'created','awaiting_payment','Pedido de teste QA do cliente (sem cobrança).');
  INSERT INTO public.payment_attempts(order_id,method,amount_cents,status,external_reference,environment)
  VALUES(_order,'pix',_p.price_cents,'pending','qa:'||_order::text,'sandbox');
  RETURN _order;
END $$;
CREATE OR REPLACE FUNCTION public.qa_customer_test_order_service(_user uuid, _product_id bigint, _idempotency_key text)
RETURNS uuid LANGUAGE sql SET search_path TO 'public','private','pg_temp' AS $$ SELECT private.qa_customer_test_order(_user,_product_id,_idempotency_key) $$;
REVOKE ALL ON FUNCTION private.qa_customer_test_order(uuid,bigint,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.qa_customer_test_order_service(uuid,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.qa_customer_test_order_service(uuid,bigint,text) TO service_role;
GRANT EXECUTE ON FUNCTION private.qa_customer_test_order(uuid,bigint,text) TO service_role;
;

-- >>> source: 20261004003141_5a31f63c-ebce-4e2b-9f29-fba5967f6f74.sql
CREATE OR REPLACE FUNCTION private.pix_confirm_order(_order_id uuid, _reference text, _received_cents bigint, _provider_status text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _o public.orders%ROWTYPE; _a public.payment_attempts%ROWTYPE; _item record;
BEGIN
  SELECT * INTO _o FROM public.orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  SELECT * INTO _a FROM public.payment_attempts WHERE order_id=_order_id AND external_reference=_reference FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ATTEMPT_NOT_FOUND'; END IF;
  IF _a.environment <> _o.environment THEN RAISE EXCEPTION 'ENVIRONMENT_MISMATCH'; END IF;
  IF _a.status='confirmed' THEN RETURN 'already_confirmed'; END IF;
  IF _received_cents < _a.amount_cents THEN
    UPDATE public.payment_attempts SET failure_reason='Valor recebido menor que o cobrado — revisão manual.' WHERE id=_a.id;
    RETURN 'amount_mismatch';
  END IF;
  UPDATE public.payment_attempts SET status='confirmed', failure_reason=NULL WHERE id=_a.id;
  IF _o.status <> 'awaiting_payment' THEN
    INSERT INTO public.order_events(order_id,event_type,description) VALUES(_order_id,'payment_review','PIX confirmado com pedido em '||_o.status||' — revisão manual.');
    RETURN 'order_not_awaiting';
  END IF;
  UPDATE public.orders SET status='paid', payment_status='confirmed', paid_at=now() WHERE id=_order_id;
  INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description)
  VALUES(_order_id,'payment_confirmed','awaiting_payment','paid','PIX confirmado ('||_provider_status||').');
  FOR _item IN SELECT oi.id, oi.product_id, oi.quantity FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=_order_id AND p.delivery_type='digital_stock' LOOP
    PERFORM public.deliver_inventory_item_service(_item.id, _o.environment);
    UPDATE public.products SET stock=greatest(stock-_item.quantity,0) WHERE id=_item.product_id;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.order_items oi LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id AND d.status='delivered' WHERE oi.order_id=_order_id AND d.id IS NULL) THEN
    UPDATE public.orders SET status='delivered' WHERE id=_order_id;
    INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'delivered','paid','delivered','Entrega automática concluída.');
    RETURN 'delivered';
  END IF;
  RETURN 'paid';
END $$;

-- Cobrança expirada/removida: cancela pedido aguardando pagamento e devolve reservas. Nunca libera nada.
CREATE OR REPLACE FUNCTION private.pix_cancel_order(_order_id uuid, _reference text, _reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,private,pg_temp AS $$
DECLARE _o public.orders%ROWTYPE; _a public.payment_attempts%ROWTYPE; _ids uuid[];
BEGIN
  SELECT * INTO _o FROM public.orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  SELECT * INTO _a FROM public.payment_attempts WHERE order_id=_order_id AND external_reference=_reference FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ATTEMPT_NOT_FOUND'; END IF;
  IF _a.status='confirmed' THEN RETURN 'already_confirmed'; END IF;
  IF _a.status='cancelled' THEN RETURN 'already_cancelled'; END IF;
  UPDATE public.payment_attempts SET status='cancelled', failure_reason=left(_reason,200) WHERE id=_a.id;
  IF _o.status <> 'awaiting_payment' THEN RETURN 'order_not_awaiting'; END IF;
  UPDATE public.orders SET status='cancelled', payment_status='failed' WHERE id=_order_id;
  SELECT array_agg(inventory_item_id) INTO _ids FROM public.inventory_reservations WHERE order_id=_order_id AND status='active';
  IF _ids IS NOT NULL THEN
    UPDATE public.inventory_reservations SET status='expired' WHERE inventory_item_id=ANY(_ids);
    INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,order_id,reason)
    SELECT i.id,i.product_id,i.batch_id,'reserved','available',_order_id,'cobrança PIX expirada/cancelada' FROM public.inventory_items i WHERE i.id=ANY(_ids) AND i.status='reserved';
    UPDATE public.inventory_items SET status='available', reserved_until=NULL WHERE id=ANY(_ids) AND status='reserved';
  END IF;
  INSERT INTO public.order_events(order_id,event_type,from_status,to_status,description) VALUES(_order_id,'cancelled','awaiting_payment','cancelled',left('PIX não pago: '||_reason,300));
  RETURN 'cancelled';
END $$;

CREATE OR REPLACE FUNCTION public.pix_cancel_order_service(_order_id uuid,_reference text,_reason text)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=public,private,pg_temp AS $$ SELECT private.pix_cancel_order(_order_id,_reference,_reason) $$;

REVOKE ALL ON FUNCTION private.pix_cancel_order(uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pix_cancel_order_service(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.pix_cancel_order(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pix_cancel_order_service(uuid,text,text) TO service_role;
;

-- >>> source: 20261004010135_cb1402a7-557e-46b5-9da2-cd53a35c27a9.sql
ALTER TABLE public.wallet_topups DROP CONSTRAINT wallet_topups_provider_check;
ALTER TABLE public.wallet_topups ADD CONSTRAINT wallet_topups_provider_check CHECK (provider = ANY (ARRAY['asaas'::text, 'sicoob'::text]));
;

-- >>> source: 20261005021943_69268cf0-7b2b-4797-89aa-9db5e0594e64.sql
CREATE OR REPLACE FUNCTION public.sync_product_stock_from_inventory()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid integer := coalesce(NEW.product_id, OLD.product_id);
BEGIN
  UPDATE public.products p SET stock = (SELECT count(*) FROM public.inventory_items i WHERE i.product_id = pid AND i.status = 'available')
   WHERE p.id = pid AND p.delivery_type = 'digital_stock';
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_product_stock_from_inventory() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER inventory_items_sync_stock AFTER INSERT OR UPDATE OF status OR DELETE ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION public.sync_product_stock_from_inventory();

CREATE OR REPLACE FUNCTION public.notify_order_delivered()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' AND NEW.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, kind, link)
    VALUES (NEW.user_id, 'Seu produto chegou!', 'Pedido #' || coalesce(NEW.order_number::text, left(NEW.id::text, 8)) || ' foi pago e entregue. Clique para ver seus produtos.', 'order_delivered', '/dashboard/ativos?pedido=' || NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.notify_order_delivered() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER orders_notify_delivered AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.notify_order_delivered();

UPDATE public.products p SET stock = (SELECT count(*) FROM public.inventory_items i WHERE i.product_id = p.id AND i.status = 'available')
 WHERE p.delivery_type = 'digital_stock' AND EXISTS (SELECT 1 FROM public.inventory_items i WHERE i.product_id = p.id);
;

-- >>> source: 20261005185835_d0966c27-b0dc-480e-a405-38f3647d862b.sql
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sku text,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS gallery text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS promo_price_cents integer,
  ADD COLUMN IF NOT EXISTS promo_starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS promo_ends_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS products_sku_unique ON public.products (sku) WHERE sku IS NOT NULL;
NOTIFY pgrst, 'reload schema';
;
