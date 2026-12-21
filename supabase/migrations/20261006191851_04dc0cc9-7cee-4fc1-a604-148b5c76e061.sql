CREATE OR REPLACE FUNCTION public.support_mark_read_service(p_user uuid, p_ticket uuid, p_until timestamptz)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO public.support_ticket_reads(ticket_id, user_id, last_read_at) VALUES (p_ticket, p_user, coalesce(p_until, now()))
  ON CONFLICT (ticket_id, user_id) DO UPDATE SET last_read_at = greatest(support_ticket_reads.last_read_at, excluded.last_read_at)
$$;