-- Only for isolated validation; not an applied migration. Existing rows unchanged.
-- Enforce per-account quotas even for direct authenticated Data API writes.
create or replace function public.franco_guard_support_rate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
declare n bigint;
begin
 if uid is null or coalesce(auth.role(),'') <> 'authenticated' then return new; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('franco-support:'||uid::text,0));
 new.created_at := now();
 if tg_table_name = 'support_tickets' then
   if new.user_id is distinct from uid then raise exception using errcode='42501',message='Operacao nao autorizada'; end if;
   select count(*) into n from public.support_tickets where user_id=uid and created_at > now()-interval '1 hour';
   if n >= 5 then raise exception using errcode='P0001',message='Muitos chamados. Aguarde antes de tentar novamente.'; end if;
 elsif tg_table_name = 'support_messages' then
   if new.sender_kind is distinct from 'customer' then raise exception using errcode='42501',message='Operacao nao autorizada'; end if;
   if new.sender_user_id is distinct from uid then raise exception using errcode='42501',message='Operacao nao autorizada'; end if;
   select count(*) into n from public.support_messages where sender_user_id=uid and created_at > now()-interval '10 minutes';
   if n >= 20 then raise exception using errcode='P0001',message='Muitas mensagens. Aguarde antes de tentar novamente.'; end if;
 end if;
 return new;
end; $$;
revoke all on function public.franco_guard_support_rate() from public, anon, authenticated;
-- Validate current indexes, RLS, staff flows and insert transaction behavior before activation.
create trigger franco_support_ticket_rate before insert on public.support_tickets for each row execute function public.franco_guard_support_rate();
create trigger franco_support_message_rate before insert on public.support_messages for each row execute function public.franco_guard_support_rate();
-- rollback: drop trigger franco_support_ticket_rate on public.support_tickets;
-- drop trigger franco_support_message_rate on public.support_messages;
-- drop function public.franco_guard_support_rate();
