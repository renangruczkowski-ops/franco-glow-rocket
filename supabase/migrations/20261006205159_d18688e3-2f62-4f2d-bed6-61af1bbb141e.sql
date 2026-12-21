-- Tabelas internas: acesso somente via service_role; nega qualquer acesso direto de usuários.
create policy "notion_sync_runs_deny_all" on public.notion_sync_runs for all to anon, authenticated using (false) with check (false);
create policy "notion_sync_conflicts_deny_all" on public.notion_sync_conflicts for all to anon, authenticated using (false) with check (false);