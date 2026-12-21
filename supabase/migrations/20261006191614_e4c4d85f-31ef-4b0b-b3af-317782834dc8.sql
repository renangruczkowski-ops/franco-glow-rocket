CREATE TABLE public.support_ticket_reads (
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticket_id, user_id)
);
GRANT ALL ON public.support_ticket_reads TO service_role;
REVOKE ALL ON public.support_ticket_reads FROM anon, authenticated;
ALTER TABLE public.support_ticket_reads ENABLE ROW LEVEL SECURITY;

-- Não lido por atendente: chamado nunca aberto por ele ("new") ou com mensagem do CLIENTE posterior à última leitura ("message").
CREATE OR REPLACE FUNCTION public.support_unread_service(p_user uuid)
RETURNS TABLE(ticket_id uuid, kind text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT t.id,
         CASE WHEN r.last_read_at IS NULL THEN 'new' ELSE 'message' END
  FROM public.support_tickets t
  LEFT JOIN public.support_ticket_reads r ON r.ticket_id = t.id AND r.user_id = p_user
  WHERE (r.last_read_at IS NULL AND t.created_at > now() - interval '90 days' AND t.status <> 'closed')
     OR EXISTS (SELECT 1 FROM public.support_messages m WHERE m.ticket_id = t.id AND m.sender_kind = 'customer' AND m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz) AND r.last_read_at IS NOT NULL)
$$;
REVOKE EXECUTE ON FUNCTION public.support_unread_service(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_unread_service(uuid) TO service_role;

-- Marca lido até o instante da última mensagem carregada (mensagem chegando depois continua não lida).
CREATE OR REPLACE FUNCTION public.support_mark_read_service(p_user uuid, p_ticket uuid, p_until timestamptz)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO public.support_ticket_reads(ticket_id, user_id, last_read_at) VALUES (p_ticket, p_user, least(coalesce(p_until, now()), now()))
  ON CONFLICT (ticket_id, user_id) DO UPDATE SET last_read_at = greatest(support_ticket_reads.last_read_at, excluded.last_read_at)
$$;
REVOKE EXECUTE ON FUNCTION public.support_mark_read_service(uuid,uuid,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_mark_read_service(uuid,uuid,timestamptz) TO service_role;