-- PROPOSTA PARA REVISAO. NAO APLICADA. Nao colocar em supabase/migrations ainda.
-- Nao ativa Mail.tm, nao cria caixas externas, nao faz HTTP.
BEGIN;

CREATE TABLE public.temp_email_mailboxes (
  owner_id uuid PRIMARY KEY, -- UUID da identidade autenticada; sem FK para auth.users
  session_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ciphertext text, -- JSON cifrado: account id, address, password, token
  iv text,
  key_version integer NOT NULL DEFAULT 1 CHECK (key_version = 1),
  status text NOT NULL DEFAULT 'creating'
    CHECK (status IN ('creating','active','closing','cleanup_pending','indeterminate')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '1 hour'),
  purge_after timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  lease_id uuid,
  lease_until timestamptz,
  CHECK ((ciphertext IS NULL) = (iv IS NULL)),
  CHECK (expires_at > created_at AND purge_after >= expires_at),
  CHECK ((lease_id IS NULL) = (lease_until IS NULL)),
  CHECK (status <> 'active' OR ciphertext IS NOT NULL)
);
GRANT ALL ON public.temp_email_mailboxes TO service_role;
REVOKE ALL ON public.temp_email_mailboxes FROM PUBLIC, anon, authenticated;
ALTER TABLE public.temp_email_mailboxes ENABLE ROW LEVEL SECURITY;
-- Sem policies de navegador: nem Admin acessa diretamente esta tabela.
CREATE INDEX temp_email_mailboxes_purge_idx ON public.temp_email_mailboxes(purge_after);

CREATE TABLE public.temp_email_mail_tm_gate (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  permits timestamptz[] NOT NULL DEFAULT '{}'::timestamptz[],
  blocked_until timestamptz NOT NULL DEFAULT '-infinity'::timestamptz,
  CHECK (cardinality(permits) <= 8)
);
GRANT ALL ON public.temp_email_mail_tm_gate TO service_role;
REVOKE ALL ON public.temp_email_mail_tm_gate FROM PUBLIC, anon, authenticated;
ALTER TABLE public.temp_email_mail_tm_gate ENABLE ROW LEVEL SECURITY;
INSERT INTO public.temp_email_mail_tm_gate(id) VALUES(true);

-- Um unico orçamento global: nao separar preview/producao/Admin/IP informado pelo cliente.
-- 1100ms de janela conservadora; despachar em ate 100ms da concessao, senao renovar.
CREATE FUNCTION public.temp_email_mail_tm_take_permit()
RETURNS TABLE(allowed boolean, retry_after_ms integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE g public.temp_email_mail_tm_gate%ROWTYPE; t timestamptz; recent timestamptz[];
BEGIN
  SELECT * INTO STRICT g FROM public.temp_email_mail_tm_gate WHERE id FOR UPDATE;
  t := clock_timestamp();
  SELECT coalesce(array_agg(x ORDER BY x), '{}'::timestamptz[]) INTO recent
    FROM unnest(g.permits) x WHERE x > t - interval '1100 milliseconds';
  IF g.blocked_until > t THEN
    UPDATE public.temp_email_mail_tm_gate SET permits=recent WHERE id;
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM (g.blocked_until-t))*1000)::integer);
  ELSIF cardinality(recent) >= 8 THEN
    UPDATE public.temp_email_mail_tm_gate SET permits=recent WHERE id;
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM (recent[1]+interval '1100 milliseconds'-t))*1000)::integer);
  ELSE
    UPDATE public.temp_email_mail_tm_gate SET permits=array_append(recent,t) WHERE id;
    RETURN QUERY SELECT true, 0;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.temp_email_mail_tm_take_permit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mail_tm_take_permit() TO service_role;

CREATE FUNCTION public.temp_email_mail_tm_backoff(p_seconds integer)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE public.temp_email_mail_tm_gate
  SET blocked_until=greatest(blocked_until,clock_timestamp()+make_interval(secs=>greatest(1,least(coalesce(p_seconds,60),86400)))) WHERE id;
$$;
REVOKE ALL ON FUNCTION public.temp_email_mail_tm_backoff(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mail_tm_backoff(integer) TO service_role;

-- A verificacao de Admin ocorre no servidor antes desta RPC; reforco de papel no banco.
-- Lease identifica a operacao, nao uma credencial. Operacao perdida NAO e retomada automaticamente.
CREATE FUNCTION public.temp_email_mailbox_claim(p_owner uuid, p_lease uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b public.temp_email_mailboxes%ROWTYPE;
BEGIN
  IF p_owner IS NULL OR p_lease IS NULL THEN RETURN false; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_owner AND role IN ('admin','super_admin')) THEN RETURN false; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=p_owner AND account_status='active') THEN RETURN false; END IF;
  INSERT INTO public.temp_email_mailboxes(owner_id) VALUES(p_owner) ON CONFLICT(owner_id) DO NOTHING;
  SELECT * INTO STRICT b FROM public.temp_email_mailboxes WHERE owner_id=p_owner FOR UPDATE;
  IF b.lease_id IS NOT NULL THEN
    IF b.lease_until <= clock_timestamp() THEN
      UPDATE public.temp_email_mailboxes SET status='indeterminate' WHERE owner_id=p_owner;
    END IF;
    RETURN false;
  END IF;
  IF b.status='indeterminate' THEN RETURN false; END IF;
  UPDATE public.temp_email_mailboxes SET lease_id=p_lease, lease_until=clock_timestamp()+interval '120 seconds' WHERE owner_id=p_owner;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.temp_email_mailbox_claim(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mailbox_claim(uuid,uuid) TO service_role;

-- Toda escrita/clear do adaptador deve filtrar owner_id E lease_id;
-- concluir antes de 120s (abort local <=90s); timeout/resultado remoto incerto -> indeterminate.
-- Apenas libera leases de operacoes comprovadamente finalizadas.
CREATE FUNCTION public.temp_email_mailbox_release(p_owner uuid, p_lease uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE public.temp_email_mailboxes SET lease_id=NULL,lease_until=NULL
  WHERE owner_id=p_owner AND lease_id=p_lease AND status <> 'indeterminate';
$$;
REVOKE ALL ON FUNCTION public.temp_email_mailbox_release(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mailbox_release(uuid,uuid) TO service_role;

-- Limpeza SOMENTE LOCAL. Nunca chama Mail.tm. Remove tambem credenciais de contas apagadas.
CREATE FUNCTION public.temp_email_mailbox_purge()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n bigint;
BEGIN
  DELETE FROM public.temp_email_mailboxes b
  WHERE (b.purge_after <= clock_timestamp() OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.user_id=b.owner_id))
  AND (b.lease_until IS NULL OR b.lease_until <= clock_timestamp());
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.temp_email_mailbox_purge() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mailbox_purge() TO service_role;

-- pg_cron ja existe; novo job local, sem tocar os jobs existentes.
SELECT cron.schedule('temp-email-local-purge','*/5 * * * *','SELECT public.temp_email_mailbox_purge()');
COMMIT;
