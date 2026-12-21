-- CANDIDATE ONLY: never register/apply/activate without separate owner authorization.
CREATE TABLE public.proxy_admission_control (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), enabled boolean NOT NULL DEFAULT false,
 paused boolean NOT NULL DEFAULT false, generation bigint NOT NULL DEFAULT 0
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.proxy_admission_control TO service_role;
ALTER TABLE public.proxy_admission_control ENABLE ROW LEVEL SECURITY;
INSERT INTO public.proxy_admission_control(id) VALUES(true);
CREATE TABLE public.proxy_admission_leases (
 id uuid PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('order','pix','wallet','supplier')),
 subscription_id uuid, generation bigint NOT NULL,
 state text NOT NULL DEFAULT 'in_flight' CHECK(state IN ('in_flight','uncertain','resolved')),
 created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.proxy_admission_leases TO service_role;
ALTER TABLE public.proxy_admission_leases ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.proxy_admission_begin(p_id uuid,p_kind text,p_subscription uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.proxy_admission_control%ROWTYPE;
BEGIN
 SELECT * INTO STRICT c FROM public.proxy_admission_control WHERE id FOR UPDATE;
 IF NOT c.enabled THEN RAISE EXCEPTION 'BARRIER_NOT_ENABLED'; END IF;
 IF c.paused THEN RETURN false; END IF;
 INSERT INTO public.proxy_admission_leases(id,kind,subscription_id,generation) VALUES(p_id,p_kind,p_subscription,c.generation);
 RETURN true;
END $$;
CREATE FUNCTION public.proxy_admission_finish(p_id uuid,p_uncertain boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.proxy_admission_leases%ROWTYPE; unresolved boolean;
BEGIN
 SELECT * INTO STRICT l FROM public.proxy_admission_leases WHERE id=p_id FOR UPDATE;
 SELECT EXISTS(SELECT 1 FROM public.proxy_fulfillments f WHERE f.subscription_id=l.subscription_id
  AND (f.payment_reference LIKE 'asaas-pending:%' OR f.state='purchase_in_flight'
   OR (f.attempt_count>0 AND f.supplier_order_uuid IS NULL AND f.state='indeterminate'))) INTO unresolved;
 UPDATE public.proxy_admission_leases SET state=CASE WHEN p_uncertain OR unresolved THEN 'uncertain' ELSE 'resolved' END,finished_at=now() WHERE id=p_id;
 RETURN true;
END $$;
CREATE FUNCTION public.proxy_admission_set(p_enabled boolean,p_paused boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.proxy_admission_control WHERE id FOR UPDATE;
 IF NOT p_enabled AND EXISTS(SELECT 1 FROM public.proxy_admission_leases WHERE state<>'resolved') THEN RAISE EXCEPTION 'UNRESOLVED_ADMISSIONS'; END IF;
 UPDATE public.proxy_admission_control SET enabled=p_enabled,paused=p_paused,generation=generation+1 WHERE id;
END $$;
CREATE FUNCTION public.proxy_admission_ready() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.proxy_admission_control WHERE id AND enabled AND paused)
 AND NOT EXISTS(SELECT 1 FROM public.proxy_admission_leases WHERE state<>'resolved')
 AND NOT EXISTS(SELECT 1 FROM public.proxy_fulfillments WHERE NOT is_qa AND
  (state='purchase_in_flight' OR payment_reference LIKE 'asaas-pending:%'
   OR (state='indeterminate' AND attempt_count>0 AND supplier_order_uuid IS NULL)))
$$;
-- Transactional guards for admission-unaware order/wallet writers. Other modules unchanged.
CREATE FUNCTION public.proxy_admission_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.proxy_admission_control%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='proxy_fulfillments' THEN
  IF NEW.state IS DISTINCT FROM 'purchase_in_flight' OR OLD.state='purchase_in_flight' THEN RETURN NEW; END IF;
 END IF;
 IF TG_TABLE_NAME='wallet_ledger' THEN
  IF NEW.reference_type IS DISTINCT FROM 'proxy_fulfillment' OR NEW.entry_type IS DISTINCT FROM 'purchase' THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO STRICT c FROM public.proxy_admission_control WHERE id FOR SHARE;
 IF c.enabled AND c.paused THEN RAISE EXCEPTION 'PROXY_PURCHASE_PAUSED'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER proxy_admission_order BEFORE INSERT ON public.proxy_subscriptions FOR EACH ROW EXECUTE FUNCTION public.proxy_admission_guard();
CREATE TRIGGER proxy_admission_wallet BEFORE INSERT ON public.wallet_ledger FOR EACH ROW EXECUTE FUNCTION public.proxy_admission_guard();
CREATE TRIGGER proxy_admission_supplier BEFORE UPDATE ON public.proxy_fulfillments FOR EACH ROW EXECUTE FUNCTION public.proxy_admission_guard();
REVOKE ALL ON FUNCTION public.proxy_admission_begin(uuid,text,uuid),public.proxy_admission_finish(uuid,boolean),public.proxy_admission_set(boolean,boolean),public.proxy_admission_ready(),public.proxy_admission_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.proxy_admission_begin(uuid,text,uuid),public.proxy_admission_finish(uuid,boolean),public.proxy_admission_set(boolean,boolean),public.proxy_admission_ready(),public.proxy_admission_guard() TO service_role;