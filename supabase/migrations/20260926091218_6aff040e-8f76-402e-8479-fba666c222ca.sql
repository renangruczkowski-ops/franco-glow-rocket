-- Revoga limpeza em massa de todas as tabelas públicas sem alterar linhas existentes.
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

-- Limita a abertura e atualização de chamados aos campos usados pelo cliente.
REVOKE INSERT, UPDATE ON public.support_tickets FROM anon, authenticated;
GRANT INSERT (subject, user_id, category, order_id) ON public.support_tickets TO authenticated;
GRANT UPDATE (status, closed_at, last_reply_at) ON public.support_tickets TO authenticated;

-- Mantém leitura/escrita próprias; o trigger verifica transições usando a identidade do JWT.
DROP POLICY IF EXISTS "Users can close their own tickets" ON public.support_tickets;
CREATE POLICY "Users can close or reply to their own tickets"
ON public.support_tickets FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.guard_customer_support_ticket_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_role text;
BEGIN
  v_role := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), '')
  );
  IF v_role IS DISTINCT FROM 'authenticated' THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL OR OLD.user_id IS DISTINCT FROM auth.uid() OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Chamado não pertence ao cliente.' USING ERRCODE = '42501';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'closed_at' - 'last_reply_at' - 'updated_at')
     IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'closed_at' - 'last_reply_at' - 'updated_at') THEN
    RAISE EXCEPTION 'Campos internos do chamado não podem ser alterados.' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'closed' THEN
    RAISE EXCEPTION 'Chamado encerrado não pode ser alterado pelo cliente.' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IS DISTINCT FROM 'closed' THEN
      RAISE EXCEPTION 'Cliente só pode encerrar o próprio chamado.' USING ERRCODE = '42501';
    END IF;
    NEW.closed_at := now();
    NEW.last_reply_at := OLD.last_reply_at;
  ELSE
    IF NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN
      RAISE EXCEPTION 'Data de encerramento não pode ser alterada.' USING ERRCODE = '42501';
    END IF;
    IF NEW.last_reply_at IS DISTINCT FROM OLD.last_reply_at THEN
      NEW.last_reply_at := now();
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_customer_support_ticket_update ON public.support_tickets;
CREATE TRIGGER guard_customer_support_ticket_update
BEFORE UPDATE ON public.support_tickets FOR EACH ROW
EXECUTE FUNCTION public.guard_customer_support_ticket_update();