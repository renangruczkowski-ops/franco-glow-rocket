-- PROPOSTA NAO APLICADA. Altera apenas a janela da funcao exclusiva Mail.tm.
-- 8 reservas por 5s + despacho em ate 4s => no maximo 8 despachos por 1s.
-- Nao amplia o limite de 8/s, nao cria tabelas, jobs ou chamadas externas.
CREATE OR REPLACE FUNCTION public.temp_email_mail_tm_take_permit()
RETURNS TABLE(allowed boolean, retry_after_ms integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE g public.temp_email_mail_tm_gate%ROWTYPE; t timestamptz; recent timestamptz[];
BEGIN
  SELECT * INTO STRICT g FROM public.temp_email_mail_tm_gate WHERE id FOR UPDATE;
  t := clock_timestamp();
  SELECT coalesce(array_agg(x ORDER BY x), '{}'::timestamptz[]) INTO recent FROM unnest(g.permits) x WHERE x > t - interval '5000 milliseconds';
  IF g.blocked_until > t THEN
    UPDATE public.temp_email_mail_tm_gate SET permits=recent WHERE id;
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM (g.blocked_until-t))*1000)::integer);
  ELSIF cardinality(recent) >= 8 THEN
    UPDATE public.temp_email_mail_tm_gate SET permits=recent WHERE id;
    RETURN QUERY SELECT false, greatest(1, ceil(extract(epoch FROM (recent[1]+interval '5000 milliseconds'-t))*1000)::integer);
  ELSE
    UPDATE public.temp_email_mail_tm_gate SET permits=array_append(recent,t) WHERE id;
    RETURN QUERY SELECT true, 0;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.temp_email_mail_tm_take_permit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.temp_email_mail_tm_take_permit() TO service_role;