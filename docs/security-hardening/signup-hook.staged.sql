-- STAGED ONLY: review in isolated database; enable Before User Created hook in Auth settings.
-- Not a migration; never execute automatically. No existing users modified.
create or replace function public.franco_before_user_created(event jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare email text := lower(trim(coalesce(event->'user'->>'email','')));
declare phone text := coalesce(event->'user'->'user_metadata'->>'phone','');
begin
  if email !~ '^[^[:space:]@]+@(gmail\.com|outlook\.com|icloud\.com)$' then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','Use Gmail, Outlook ou iCloud.'));
  end if;
  if phone !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Informe um celular valido com DDD.'));
  end if;
  return '{}'::jsonb;
end; $$;
revoke all on function public.franco_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.franco_before_user_created(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
-- Configure postgres hook: public.franco_before_user_created. Verify existing admin/test invitation flows first.
